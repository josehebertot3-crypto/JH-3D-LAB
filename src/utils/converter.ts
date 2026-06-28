// 3D Model conversion helper utility (GLB to STL, OBJ, and 3MF)
// Designed for client-side processing to ensure high-fidelity actual file exports

interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface ExtractedMesh {
  vertices: Vector3[];
  indices: number[];
}

// 1. Fetch and Parse GLB file binary structure
export async function extractMeshFromGLB(glbUrl: string): Promise<ExtractedMesh> {
  const response = await fetch(glbUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch model file: ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  
  const view = new DataView(arrayBuffer);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546C67) { // "glTF"
    throw new Error("Formato de arquivo GLB inválido.");
  }
  
  const totalLength = view.getUint32(8, true);
  
  let jsonChunk: any = null;
  let binaryBuffer: ArrayBuffer | null = null;
  
  let offset = 12;
  while (offset < totalLength) {
    if (offset + 8 > totalLength) break;
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    
    const chunkData = arrayBuffer.slice(offset + 8, offset + 8 + chunkLength);
    if (chunkType === 0x4E4F534A) { // JSON chunk
      const decoder = new TextDecoder("utf-8");
      const jsonText = decoder.decode(chunkData);
      jsonChunk = JSON.parse(jsonText);
    } else if (chunkType === 0x004E4942) { // BIN chunk
      binaryBuffer = chunkData;
    }
    offset += 8 + chunkLength;
  }
  
  if (!jsonChunk) {
    throw new Error("Dados de estrutura JSON não encontrados no modelo.");
  }
  
  const vertices: Vector3[] = [];
  const indices: number[] = [];
  
  // Helper to read raw accessor data
  const getAccessorData = (accessorIndex: number): number[] => {
    const accessor = jsonChunk.accessors[accessorIndex];
    if (accessor.bufferView === undefined) return [];
    
    const bufferView = jsonChunk.bufferViews[accessor.bufferView];
    const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const totalByteLength = bufferView.byteLength;
    
    const rawBuffer = binaryBuffer || new ArrayBuffer(0);
    const componentType = accessor.componentType;
    const count = accessor.count;
    const type = accessor.type;
    
    let numComponents = 1;
    if (type === "VEC2") numComponents = 2;
    else if (type === "VEC3") numComponents = 3;
    else if (type === "VEC4") numComponents = 4;
    else if (type === "MAT4") numComponents = 16;
    
    const dataView = new DataView(rawBuffer, byteOffset, totalByteLength);
    const data: number[] = [];
    
    let byteStride = bufferView.byteStride || 0;
    if (byteStride === 0) {
      let componentSize = 1;
      if (componentType === 5120 || componentType === 5121) componentSize = 1; // BYTE, UNSIGNED_BYTE
      else if (componentType === 5122 || componentType === 5123) componentSize = 2; // SHORT, UNSIGNED_SHORT
      else if (componentType === 5125 || componentType === 5126) componentSize = 4; // UNSIGNED_INT, FLOAT
      byteStride = componentSize * numComponents;
    }
    
    for (let i = 0; i < count; i++) {
      const elementOffset = i * byteStride;
      for (let c = 0; c < numComponents; c++) {
        const componentOffset = elementOffset + c * (componentType === 5126 || componentType === 5125 ? 4 : 2);
        if (componentOffset + (componentType === 5126 || componentType === 5125 ? 4 : 2) > dataView.byteLength) {
          continue; // Guard against out of bounds
        }
        
        if (componentType === 5126) { // FLOAT
          data.push(dataView.getFloat32(componentOffset, true));
        } else if (componentType === 5123) { // UNSIGNED_SHORT
          data.push(dataView.getUint16(componentOffset, true));
        } else if (componentType === 5125) { // UNSIGNED_INT
          data.push(dataView.getUint32(componentOffset, true));
        } else if (componentType === 5121) { // UNSIGNED_BYTE
          data.push(dataView.getUint8(componentOffset));
        } else if (componentType === 5122) { // SHORT
          data.push(dataView.getInt16(componentOffset, true));
        }
      }
    }
    return data;
  };
  
  if (jsonChunk.meshes) {
    for (const mesh of jsonChunk.meshes) {
      for (const primitive of mesh.primitives) {
        const posAccessorIndex = primitive.attributes.POSITION;
        if (posAccessorIndex === undefined) continue;
        
        const posData = getAccessorData(posAccessorIndex);
        const startVertexIndex = vertices.length;
        
        for (let i = 0; i < posData.length; i += 3) {
          vertices.push({ x: posData[i], y: posData[i+1], z: posData[i+2] });
        }
        
        if (primitive.indices !== undefined) {
          const indexData = getAccessorData(primitive.indices);
          for (const idx of indexData) {
            indices.push(startVertexIndex + idx);
          }
        } else {
          // Non-indexed: Sequential triangles
          for (let i = 0; i < posData.length / 3; i++) {
            indices.push(startVertexIndex + i);
          }
        }
      }
    }
  }
  
  return { vertices, indices };
}

// 2. Generate Binary STL (Stereolithography) Blob
export function generateBinarySTL(mesh: ExtractedMesh): Blob {
  const { vertices, indices } = mesh;
  const numTriangles = Math.floor(indices.length / 3);
  const bufferSize = 80 + 4 + numTriangles * 50;
  const buffer = new ArrayBuffer(bufferSize);
  const view = new DataView(buffer);
  
  // Header (80 bytes empty)
  for (let i = 0; i < 80; i++) {
    view.setUint8(i, 0);
  }
  
  // Number of triangles (4 bytes)
  view.setUint32(80, numTriangles, true);
  
  let offset = 84;
  for (let i = 0; i < numTriangles * 3; i += 3) {
    const v1 = vertices[indices[i]];
    const v2 = vertices[indices[i+1]];
    const v3 = vertices[indices[i+2]];
    
    if (!v1 || !v2 || !v3) continue;

    // Triangle Normal (calculated)
    const ux = v2.x - v1.x;
    const uy = v2.y - v1.y;
    const uz = v2.z - v1.z;
    const vx = v3.x - v1.x;
    const vy = v3.y - v1.y;
    const vz = v3.z - v1.z;
    
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    
    view.setFloat32(offset, nx / len, true);
    view.setFloat32(offset + 4, ny / len, true);
    view.setFloat32(offset + 8, nz / len, true);
    
    // Vertex 1
    view.setFloat32(offset + 12, v1.x, true);
    view.setFloat32(offset + 16, v1.y, true);
    view.setFloat32(offset + 20, v1.z, true);
    
    // Vertex 2
    view.setFloat32(offset + 24, v2.x, true);
    view.setFloat32(offset + 28, v2.y, true);
    view.setFloat32(offset + 32, v2.z, true);
    
    // Vertex 3
    view.setFloat32(offset + 36, v3.x, true);
    view.setFloat32(offset + 40, v3.y, true);
    view.setFloat32(offset + 44, v3.z, true);
    
    // Attribute byte count (2 bytes)
    view.setUint16(offset + 48, 0, true);
    
    offset += 50;
  }
  
  return new Blob([buffer], { type: 'application/octet-stream' });
}

// 3. Generate OBJ (Wavefront) Blob
export function generateOBJ(mesh: ExtractedMesh): Blob {
  const { vertices, indices } = mesh;
  let objText = "# OBJ gerado por JH3DLAB\n";
  
  for (const v of vertices) {
    objText += `v ${v.x.toFixed(6)} ${v.y.toFixed(6)} ${v.z.toFixed(6)}\n`;
  }
  
  const numTriangles = Math.floor(indices.length / 3);
  for (let i = 0; i < numTriangles; i++) {
    const idx = i * 3;
    objText += `f ${indices[idx] + 1} ${indices[idx+1] + 1} ${indices[idx+2] + 1}\n`;
  }
  
  return new Blob([objText], { type: 'text/plain' });
}

// 4. Generate 3MF (3D Manufacturing Format) Blob as a Store-only ZIP archive
export function generate3MF(mesh: ExtractedMesh, name: string): Blob {
  const { vertices, indices } = mesh;
  
  // 1. Generate 3dmodel.model XML content
  let verticesXml = "";
  for (const v of vertices) {
    verticesXml += `          <vertex x="${(v.x * 1000).toFixed(4)}" y="${(v.y * 1000).toFixed(4)}" z="${(v.z * 1000).toFixed(4)}" />\n`;
  }
  
  let trianglesXml = "";
  const numTriangles = Math.floor(indices.length / 3);
  for (let i = 0; i < numTriangles; i++) {
    const idx = i * 3;
    trianglesXml += `          <triangle v1="${indices[idx]}" v2="${indices[idx+1]}" v3="${indices[idx+2]}" />\n`;
  }

  const modelXml = `<?xml version="1.0" encoding="utf-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${name}</metadata>
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>
\n${verticesXml}        </vertices>
        <triangles>
\n${trianglesXml}        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1" />
  </build>
</model>`;

  // 2. Generate standard [Content_Types].xml content
  const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

  // 3. Generate standard _rels/.rels relationships content
  const relsXml = `<?xml version="1.0" encoding="utf-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  // 4. Create ZIP package
  const files = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: '3D/3dmodel.model', content: modelXml }
  ];

  return createZipArchive(files);
}

// Low-level helper: CRC-32 Calculation (required for ZIP headers)
function computeCRC32(data: Uint8Array): number {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c;
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// Low-level helper: Creates uncompressed ZIP container
function createZipArchive(files: { name: string; content: string }[]): Blob {
  const binaryFiles = files.map(f => {
    const data = new TextEncoder().encode(f.content);
    return { name: f.name, data, crc: computeCRC32(data) };
  });

  const parts: Uint8Array[] = [];
  const centralDirectoryHeaders: Uint8Array[] = [];
  let currentOffset = 0;

  for (const file of binaryFiles) {
    const nameBytes = new TextEncoder().encode(file.name);
    
    // Local File Header
    const lfh = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(lfh.buffer);
    
    view.setUint32(0, 0x04034b50, true);         // Local file header signature
    view.setUint16(4, 10, true);                 // Version needed to extract
    view.setUint16(6, 0, true);                  // General purpose bit flag
    view.setUint16(8, 0, true);                  // Compression method (0 = Store)
    view.setUint16(10, 0, true);                 // Last mod file time
    view.setUint16(12, 0, true);                 // Last mod file date
    view.setUint32(14, file.crc, true);          // CRC-32
    view.setUint32(18, file.data.length, true);  // Compressed size
    view.setUint32(22, file.data.length, true);  // Uncompressed size
    view.setUint16(26, nameBytes.length, true);  // File name length
    view.setUint16(28, 0, true);                 // Extra field length
    
    lfh.set(nameBytes, 30);
    
    parts.push(lfh);
    parts.push(file.data);

    // Central Directory Header
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdhView = new DataView(cdh.buffer);
    
    cdhView.setUint32(0, 0x02014b50, true);        // Central file header signature
    cdhView.setUint16(4, 10, true);                // Version made by
    cdhView.setUint16(6, 10, true);                // Version needed to extract
    cdhView.setUint16(8, 0, true);                 // General purpose bit flag
    cdhView.setUint16(10, 0, true);                // Compression method
    cdhView.setUint16(12, 0, true);                // Last mod file time
    cdhView.setUint16(14, 0, true);                // Last mod file date
    cdhView.setUint32(16, file.crc, true);         // CRC-32
    cdhView.setUint32(20, file.data.length, true); // Compressed size
    cdhView.setUint32(24, file.data.length, true); // Uncompressed size
    cdhView.setUint16(28, nameBytes.length, true); // File name length
    cdhView.setUint16(30, 0, true);                // Extra field length
    cdhView.setUint16(32, 0, true);                // File comment length
    cdhView.setUint16(34, 0, true);                // Disk number start
    cdhView.setUint16(36, 0, true);                // Internal file attributes
    cdhView.setUint32(38, 0, true);                // External file attributes
    cdhView.setUint32(42, currentOffset, true);    // Relative offset of local header
    
    cdh.set(nameBytes, 46);
    centralDirectoryHeaders.push(cdh);

    currentOffset += lfh.length + file.data.length;
  }

  const cdhTotalLength = centralDirectoryHeaders.reduce((acc, val) => acc + val.length, 0);

  // End of Central Directory Record
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  
  eocdView.setUint32(0, 0x06054b50, true);                     // End of central directory signature
  eocdView.setUint16(4, 0, true);                              // Number of this disk
  eocdView.setUint16(6, 0, true);                              // Disk where central directory starts
  eocdView.setUint16(8, centralDirectoryHeaders.length, true);  // Number of central directory records on this disk
  eocdView.setUint16(10, centralDirectoryHeaders.length, true); // Total number of central directory records
  eocdView.setUint32(12, cdhTotalLength, true);                // Size of central directory
  eocdView.setUint32(16, currentOffset, true);                 // Offset of start of central directory, relative to start of archive
  eocdView.setUint16(20, 0, true);                             // Comment length

  parts.push(...centralDirectoryHeaders);
  parts.push(eocd);

  return new Blob(parts, { type: 'application/3mf+zip' });
}
