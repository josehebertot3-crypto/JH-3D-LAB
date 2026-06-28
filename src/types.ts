export type TaskStatus = 'queued' | 'running' | 'success' | 'failed' | 'idle';

export interface ModelTask {
  id: string;               // Local ID or Tripo Task ID
  tripoTaskId?: string;     // Task ID on Tripo AI
  name: string;             // User-given or auto-generated name
  type: 'text_to_3d' | 'image_to_3d' | 'refine_model';
  status: TaskStatus;
  prompt?: string;          // Used in text_to_3d
  imageSrc?: string;        // Local preview of uploaded image
  fileToken?: string;       // Tripo file upload token
  modelUrl?: string;        // GLB model URL
  thumbnailUrl?: string;    // Rendering preview URL from Tripo
  progress: number;         // 0 - 100
  createdAt: string;
  error?: string;
  modelStyle?: string;
  faceCount?: number;
}

export interface TripoBalance {
  balance: number;
  frozen: number;
}

export interface PredefinedExample {
  id: string;
  name: string;
  prompt: string;
  modelUrl: string;
  thumbnailUrl: string;
  type: 'text_to_3d' | 'image_to_3d';
  imageSrc?: string;
}
