import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// API de demostración para el requerimiento RF-01.
const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || 'http://127.0.0.1:5173',
}));
app.use(express.json({ limit: '32kb' }));

const base = process.env.SUPABASE_URL;
const issuer = base ? `${base.replace(/\/$/, '')}/auth/v1` : null;
const jwks = issuer
  ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
  : null;

// Ruta pública para comprobar que Express funciona.
app.get('/health', (_request, response) => {
  response.json({ ok: true, app: 'MedFamily', stage: 'RF-01' });
});

// Ejemplo de ruta protegida: requiere JWT válido y MFA AAL2.
app.get('/api/me', async (request, response) => {
  if (!jwks || !issuer) {
    return response.status(503).json({ error: 'Supabase no configurado' });
  }

  const token = (request.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];

  if (!token) {
    return response.status(401).json({ error: 'Token requerido' });
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: process.env.SUPABASE_JWT_AUDIENCE || 'authenticated',
    });

    if (payload.aal !== 'aal2') {
      return response.status(403).json({
        error: 'Autenticación MFA (AAL2) requerida',
      });
    }

    return response.json({ userId: payload.sub, aal: payload.aal });
  } catch {
    return response.status(401).json({
      error: 'Token no válido o no soportado por JWKS',
    });
  }
});

const port = Number(process.env.PORT) || 8000;
app.listen(port, () => {
  console.log(`MedFamily API http://127.0.0.1:${port}`);
});
