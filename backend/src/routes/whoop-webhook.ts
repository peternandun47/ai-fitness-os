import type { Request, Response } from 'express';
import { receiveWhoopWebhook } from '../services/whoop';

export function whoopWebhookHandler(req: Request, res: Response): void {
  const signature = req.header('X-WHOOP-Signature') ?? undefined;
  const timestamp = req.header('X-WHOOP-Signature-Timestamp') ?? undefined;
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

  try {
    receiveWhoopWebhook(rawBody, signature, timestamp);
    res.status(200).json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes('signature') || message.includes('Signature')) {
      res.status(401).json({ error: message });
      return;
    }
    res.status(400).json({ error: message });
  }
}
