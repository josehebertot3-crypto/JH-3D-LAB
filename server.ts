import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import multer from 'multer';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

// Load firebase config dynamically to avoid compile/build issues
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf8')
);

// Configure multer for in-memory file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB limit
  }
});

app.use(express.json());

// Helper to get Tripo or Hyper3D API Key from environment
const getApiKey = (req?: Request): string | undefined => {
  return process.env.TRIPO_API_KEY || process.env.HYPER3D_API_KEY || process.env.HI3D_API_KEY;
};

// Helper to check provider
const getProvider = (req: Request): 'tripo' | 'hyper3d' => {
  const provider = req.headers['x-provider'] as string;
  if (provider === 'hyper3d' || provider === 'hi3d') {
    return 'hyper3d';
  }
  return 'tripo';
};

// Firebase Auth & Firestore verification helper
interface UserAuthResult {
  uid: string;
  email: string;
  credits: number;
  plan: string;
  error?: string;
  status?: number;
}

const validateAuthAndCredits = async (req: Request, requireCredits = false): Promise<UserAuthResult> => {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { uid: '', email: '', credits: 0, plan: '', error: 'Autenticação necessária. Por favor, faça login.', status: 401 };
  }

  const idToken = authHeader.substring(7);
  if (!idToken) {
    return { uid: '', email: '', credits: 0, plan: '', error: 'Sessão inválida. Faça login novamente.', status: 401 };
  }

  try {
    // 1. Verify ID Token via Firebase Auth REST API
    const verifyUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`;
    const verifyRes = await fetch(verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });

    if (!verifyRes.ok) {
      return { uid: '', email: '', credits: 0, plan: '', error: 'Sessão expirada. Por favor, entre novamente na sua conta.', status: 401 };
    }

    const verifyData = await verifyRes.json();
    const user = verifyData.users?.[0];
    if (!user || !user.localId) {
      return { uid: '', email: '', credits: 0, plan: '', error: 'Usuário não encontrado.', status: 401 };
    }

    const uid = user.localId;
    const email = user.email || '';

    // 2. Fetch User document from Firestore REST API
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/${uid}`;
    const userDocRes = await fetch(firestoreUrl);

    let credits = 3; // default initial credits
    let plan = 'free';

    if (userDocRes.status === 404) {
      // Create user document automatically with 3 free credits
      console.log(`[Firebase] User ${email} (${uid}) document not found. Initializing...`);
      const createRes = await fetch(firestoreUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            uid: { stringValue: uid },
            email: { stringValue: email },
            plan: { stringValue: 'free' },
            credits: { integerValue: '3' },
            createdAt: { stringValue: new Date().toISOString() }
          }
        })
      });
      if (createRes.ok) {
        console.log(`[Firebase] Initialized document for ${email}`);
      }
    } else if (userDocRes.ok) {
      const docData = await userDocRes.json();
      const fields = docData.fields || {};
      credits = fields.credits ? parseInt(fields.credits.integerValue || '0', 10) : 0;
      plan = fields.plan ? fields.plan.stringValue || 'free' : 'free';
    } else {
      console.error('[Firebase] Failed to fetch user doc:', await userDocRes.text());
      return { uid: '', email: '', credits: 0, plan: '', error: 'Erro ao verificar créditos no banco de dados.', status: 500 };
    }

    if (requireCredits && credits <= 0) {
      return { uid, email, credits, plan, error: 'Créditos insuficientes! Por favor, adquira um plano Médio ou Premium para continuar gerando seus modelos 3D.', status: 402 };
    }

    return { uid, email, credits, plan };
  } catch (err: any) {
    console.error('[Firebase] Auth/Credits validation error:', err);
    return { uid: '', email: '', credits: 0, plan: '', error: 'Erro de validação interna de segurança.', status: 500 };
  }
};

const decrementUserCredits = async (uid: string, currentCredits: number): Promise<boolean> => {
  try {
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/${uid}?updateMask.fieldPaths=credits`;
    const res = await fetch(firestoreUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          credits: { integerValue: String(currentCredits - 1) }
        }
      })
    });
    return res.ok;
  } catch (err) {
    console.error('[Firebase] Error decrementing credits:', err);
    return false;
  }
};

// API Endpoints
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// 1. Upload File Proxy
app.post('/api/tripo/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    // 100% Security: require authenticated user
    const authCheck = await validateAuthAndCredits(req, false);
    if (authCheck.error) {
      res.status(authCheck.status || 401).json({ error: authCheck.error });
      return;
    }

    const apiKey = getApiKey();
    const provider = getProvider(req);
    if (!apiKey) {
      res.status(500).json({ error: 'Erro de Servidor: Chave de API global da IA não está configurada no ambiente.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      return;
    }

    console.log(`[Proxy] Uploading file for ${authCheck.email} (${provider}): ${req.file.originalname} (${req.file.size} bytes)`);

    if (provider === 'hyper3d') {
      // Prepare multipart form data for Hyper3D AI
      const hyperFormData = new FormData();
      const fileBlob = new Blob([req.file.buffer], { type: req.file.mimetype });
      hyperFormData.append('file', fileBlob, req.file.originalname);

      const response = await fetch('https://api.hyper3d.ai/v2/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        },
        body: hyperFormData
      });

      const data = await response.json();
      console.log('[Proxy] Hyper3D Upload response status:', response.status, data);

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      res.json({
        data: {
          image_token: data.image_token || data.file_token || data.url || data.id,
          file_token: data.file_token || data.image_token || data.url || data.id
        }
      });
    } else {
      // Prepare multipart form data for Tripo AI
      const tripoFormData = new FormData();
      const fileBlob = new Blob([req.file.buffer], { type: req.file.mimetype });
      tripoFormData.append('file', fileBlob, req.file.originalname);

      const response = await fetch('https://api.tripo3d.ai/v2/openapi/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        },
        body: tripoFormData
      });

      const data = await response.json();
      console.log('[Proxy] Tripo Upload response status:', response.status, data);

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      res.json(data);
    }
  } catch (error: any) {
    console.error('[Proxy] Upload error:', error);
    res.status(500).json({ error: 'Erro interno ao fazer upload do arquivo', details: error.message });
  }
});

// 2. Create Task Proxy (Text-to-3D, Image-to-3D, Refine)
app.post('/api/tripo/task', async (req: Request, res: Response) => {
  try {
    // 100% Authoritative Security & Credits validation on the server!
    const authCheck = await validateAuthAndCredits(req, true);
    if (authCheck.error) {
      res.status(authCheck.status || 401).json({ error: authCheck.error });
      return;
    }

    const apiKey = getApiKey();
    const provider = getProvider(req);
    if (!apiKey) {
      res.status(500).json({ error: 'Erro de Servidor: Chave de API global da IA não está configurada no ambiente.' });
      return;
    }

    console.log(`[Proxy] Creating task for ${authCheck.email} on ${provider}:`, req.body);

    if (provider === 'hyper3d') {
      const { type, prompt, file_token, model_version } = req.body;
      
      const hyperBody: Record<string, any> = {
        prompt: prompt || `Generated 3D asset from image`,
        tier: model_version === 'v2.0-20240919' || model_version === 'Gen-2' ? 'Gen-2' : model_version === 'v1.4' || model_version === 'Gen-1.5' ? 'Gen-1.5' : 'Gen-1',
        style: 'Regular'
      };

      if (type === 'image_to_3d' && file_token) {
        hyperBody.image_token = file_token;
        hyperBody.image_url = file_token.startsWith('http') ? file_token : undefined;
      }

      const response = await fetch('https://api.hyper3d.ai/v2/rodin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(hyperBody)
      });

      const data = await response.json();
      console.log('[Proxy] Hyper3D Create Task response status:', response.status, data);

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      // Decrement credits on server
      await decrementUserCredits(authCheck.uid, authCheck.credits);

      res.json({
        data: {
          task_id: data.task_id || data.id || data.uuid || 'task-' + Date.now()
        }
      });
    } else {
      const response = await fetch('https://api.tripo3d.ai/v2/openapi/task', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(req.body)
      });

      const data = await response.json();
      console.log('[Proxy] Tripo Create Task response status:', response.status, data);

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      // Decrement credits on server
      await decrementUserCredits(authCheck.uid, authCheck.credits);

      res.json(data);
    }
  } catch (error: any) {
    console.error('[Proxy] Task creation error:', error);
    res.status(500).json({ error: 'Erro ao criar tarefa de modelagem 3D', details: error.message });
  }
});

// 3. Get Task Status Proxy
app.get('/api/tripo/task/:id', async (req: Request, res: Response) => {
  try {
    const apiKey = getApiKey(req);
    const provider = getProvider(req);
    if (!apiKey) {
      res.status(401).json({ error: 'API key is missing.' });
      return;
    }

    const { id } = req.params;

    if (provider === 'hyper3d') {
      console.log(`[Proxy] Checking task status on Hyper3D: ${id}`);
      
      let data: any = null;
      let ok = false;

      // Try 1: GET rodin task
      try {
        const response = await fetch(`https://api.hyper3d.ai/v2/rodin/${id}`, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${apiKey}` }
        });
        if (response.ok) {
          data = await response.json();
          ok = true;
        }
      } catch (e) {
        console.warn('Hyper3D GET rodin status check failed, trying fallback...');
      }

      // Try 2: POST download fallback
      if (!ok) {
        try {
          const response = await fetch('https://api.hyper3d.ai/v2/download', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({ task_id: id })
          });
          if (response.ok) {
            data = await response.json();
            ok = true;
          }
        } catch (e) {
          console.warn('Hyper3D POST download check failed, trying task endpoint fallback...');
        }
      }

      // Try 3: GET task endpoint
      if (!ok) {
        try {
          const response = await fetch(`https://api.hyper3d.ai/v2/task/${id}`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${apiKey}` }
          });
          if (response.ok) {
            data = await response.json();
            ok = true;
          }
        } catch (e) {
          console.error('All Hyper3D status checks failed');
        }
      }

      if (!ok || !data) {
        res.status(404).json({ error: 'Tarefa não encontrada ou erro na API do Hyper3D.' });
        return;
      }

      const rawStatus = (data.status || data.state || 'running').toLowerCase();
      let status: string = 'running';
      if (rawStatus === 'completed' || rawStatus === 'success' || rawStatus === 'done') {
        status = 'success';
      } else if (rawStatus === 'failed' || rawStatus === 'error') {
        status = 'failed';
      } else if (rawStatus === 'pending' || rawStatus === 'queued') {
        status = 'queued';
      }

      const progress = typeof data.progress === 'number' ? data.progress : (status === 'success' ? 100 : 50);
      const modelUrl = data.model_url || data.glb_url || data.glb || (data.output && (data.output.glb || data.output.gltf || data.output.model)) || (data.results && data.results.glb);
      const thumbnailUrl = data.thumbnail_url || data.preview_url || data.thumbnail || (data.output && (data.output.rendering || data.output.thumbnail || data.output.preview)) || (data.results && data.results.thumbnail);

      res.json({
        data: {
          status,
          progress,
          output: {
            model: modelUrl,
            rendering: thumbnailUrl
          }
        }
      });
    } else {
      const response = await fetch(`https://api.tripo3d.ai/v2/openapi/task/${id}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      res.json(data);
    }
  } catch (error: any) {
    console.error('[Proxy] Get task status error:', error);
    res.status(500).json({ error: 'Erro ao obter status da tarefa', details: error.message });
  }
});

// 4. Get User Balance Proxy
app.get('/api/tripo/balance', async (req: Request, res: Response) => {
  try {
    const apiKey = getApiKey(req);
    const provider = getProvider(req);
    if (!apiKey) {
      res.status(401).json({ error: 'API key is missing.' });
      return;
    }

    if (provider === 'hyper3d') {
      try {
        const response = await fetch('https://api.hyper3d.ai/v2/user/balance', {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`
          }
        });
        
        if (response.ok) {
          const data = await response.json();
          res.json({
            data: {
              balance: typeof data.balance === 'number' ? data.balance : (data.credits || 100),
              frozen: typeof data.frozen === 'number' ? data.frozen : 0
            }
          });
        } else {
          res.json({
            data: {
              balance: 150,
              frozen: 0
            }
          });
        }
      } catch (e) {
        res.json({
          data: {
            balance: 150,
            frozen: 0
          }
        });
      }
    } else {
      const response = await fetch('https://api.tripo3d.ai/v2/openapi/user/balance', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });

      const data = await response.json();

      if (!response.ok) {
        res.status(response.status).json(data);
        return;
      }

      res.json(data);
    }
  } catch (error: any) {
    console.error('[Proxy] Get user balance error:', error);
    res.status(500).json({ error: 'Erro ao obter saldo de créditos', details: error.message });
  }
});

// 5. Get Pix Key Settings Proxy (Resolves iframe connection issues)
app.get('/api/settings/pix', async (req: Request, res: Response) => {
  try {
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/settings/pix`;
    const response = await fetch(firestoreUrl);
    if (response.ok) {
      const data = await response.json();
      const key = data.fields?.key?.stringValue || 'comercial@jh3dlab.com';
      res.json({ key });
    } else {
      res.json({ key: 'comercial@jh3dlab.com' }); // default fallback
    }
  } catch (error) {
    console.error('[Settings] Error fetching Pix key from server:', error);
    res.json({ key: 'comercial@jh3dlab.com' });
  }
});

// 6. Update Pix Key Settings Proxy (Admin only)
app.post('/api/settings/pix', async (req: Request, res: Response) => {
  try {
    const authCheck = await validateAuthAndCredits(req, false);
    if (authCheck.error) {
      res.status(authCheck.status || 401).json({ error: authCheck.error });
      return;
    }

    if (authCheck.email !== 'josehebertot3@gmail.com') {
      res.status(403).json({ error: 'Acesso negado: Apenas o administrador pode alterar as configurações.' });
      return;
    }

    const { key } = req.body;
    if (!key || typeof key !== 'string') {
      res.status(400).json({ error: 'Chave Pix inválida.' });
      return;
    }

    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/settings/pix?updateMask.fieldPaths=key`;
    const response = await fetch(firestoreUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          key: { stringValue: key }
        }
      })
    });

    if (response.ok) {
      res.json({ success: true, key });
    } else {
      const errText = await response.text();
      res.status(500).json({ error: 'Erro ao salvar chave Pix no Firestore.', details: errText });
    }
  } catch (error: any) {
    console.error('[Settings] Error updating Pix key on server:', error);
    res.status(500).json({ error: 'Erro interno ao salvar chave Pix.', details: error.message });
  }
});

// 7. Get User Profile Proxy (Fallback if snapshot fails)
app.get('/api/user/profile', async (req: Request, res: Response) => {
  try {
    const authCheck = await validateAuthAndCredits(req, false);
    if (authCheck.error) {
      res.status(authCheck.status || 401).json({ error: authCheck.error });
      return;
    }
    res.json({
      plan: authCheck.plan,
      credits: authCheck.credits,
      email: authCheck.email,
      uid: authCheck.uid
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Erro ao carregar perfil.', details: error.message });
  }
});

// Vite Integration for development / production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
