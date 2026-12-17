const env = require('../config/env');

function isWhatsAppConfigured() {
  return Boolean(env.whatsapp.accessToken && env.whatsapp.phoneNumberId);
}

function formatWhatsAppPhone(mobile) {
  return String(mobile || '').replace(/[^0-9]/g, '');
}

async function sendWhatsAppMessage({ to, body, templateName = null, templateParams = [] }) {
  if (!isWhatsAppConfigured()) {
    return {
      delivered: false,
      status: 'not_configured',
      message: 'WhatsApp Business Cloud API credentials are not configured.',
    };
  }

  const endpoint = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;
  const recipient = formatWhatsAppPhone(to);

  const payload = templateName
    ? {
        messaging_product: 'whatsapp',
        to: recipient,
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'en' },
          components: templateParams.length
            ? [
                {
                  type: 'body',
                  parameters: templateParams.map((text) => ({ type: 'text', text: String(text) })),
                },
              ]
            : undefined,
        },
      }
    : {
        messaging_product: 'whatsapp',
        to: recipient,
        type: 'text',
        text: { body },
      };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      delivered: false,
      status: 'failed',
      error: data?.error?.message || `HTTP ${response.status}`,
    };
  }

  return {
    delivered: true,
    status: 'sent',
    messageId: data?.messages?.[0]?.id || '',
  };
}

module.exports = {
  isWhatsAppConfigured,
  sendWhatsAppMessage,
};
