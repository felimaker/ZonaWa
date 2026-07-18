# ZonaWa - CRM Integration API Spec

## Purpose
Describir los endpoints expuestos por ZonaWa para permitir a CRMs externos integrarse, enviar mensajes de WhatsApp en tiempo real, listar conversaciones y recibir eventos mediante Webhooks.

---

## 1. Autenticación

Todas las peticiones a la API de CRM deben incluir una cabecera de autenticación Bearer con la API Key generada desde el panel de ZonaWa:

```http
Authorization: Bearer zw_live_abc123...
```

La API Key se valida en el backend aplicando un hash SHA-256 sobre el token enviado y contrastándolo con el valor guardado en la tabla `crm_api_keys`.

---

## 2. Endpoints de la API REST

### A. Listar Conversaciones
Retorna las conversaciones activas para las instancias asociadas al usuario.
* **Endpoint:** `GET /crm-api/v1/conversations`
* **Response (200 OK):**
  ```json
  [
    {
      "id": "conv-uuid-123",
      "customer_phone": "573000000000",
      "customer_name": "Juan Perez",
      "unread_count": 0,
      "last_message": {
        "text": "Hola, ¿cómo estás?",
        "timestamp": "2026-07-18T05:00:00Z"
      }
    }
  ]
  ```

### B. Listar Mensajes de Conversación
Retorna el historial de mensajes para una conversación específica.
* **Endpoint:** `GET /crm-api/v1/conversations/:id/messages`
* **Response (200 OK):**
  ```json
  [
    {
      "id": "msg-uuid-1",
      "sender": "customer",
      "content": "Hola, ¿cómo estás?",
      "created_at": "2026-07-18T05:00:00Z"
    },
    {
      "id": "msg-uuid-2",
      "sender": "bot",
      "content": "¡Hola! Estoy muy bien, ¿en qué te puedo colaborar?",
      "created_at": "2026-07-18T05:00:15Z"
    }
  ]
  ```

### C. Enviar Mensaje de WhatsApp (Puente en Tiempo Real)
Envía un mensaje de texto a través del número de WhatsApp conectado.
* **Endpoint:** `POST /crm-api/v1/messages/send`
* **Request Body:**
  ```json
  {
    "number_id": "whatsapp-number-uuid",
    "recipient_phone": "573000000000",
    "text": "Mensaje enviado desde el CRM"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "id": "new-message-uuid",
    "sender": "agent",
    "content": "Mensaje enviado desde el CRM",
    "created_at": "2026-07-18T05:15:00Z",
    "status": "sent"
  }
  ```

---

## 3. Suscripción a Webhooks (Eventos del CRM)

Permite al CRM registrar un endpoint para recibir eventos del chat en tiempo real.

### A. Registrar Webhook
* **Endpoint:** `POST /crm-api/v1/webhooks`
* **Request Body:**
  ```json
  {
    "url": "https://crm.cliente.com/webhooks/zonawa",
    "events": ["message.received", "message.sent"]
  }
  ```
* **Response (201 Created):**
  ```json
  {
    "id": "webhook-uuid",
    "url": "https://crm.cliente.com/webhooks/zonawa",
    "secret": "zw_sec_xyz789...",
    "events": ["message.received", "message.sent"],
    "is_active": true
  }
  ```

### B. Listar Webhooks
* **Endpoint:** `GET /crm-api/v1/webhooks`
* **Response (200 OK):**
  ```json
  [
    {
      "id": "webhook-uuid",
      "url": "https://crm.cliente.com/webhooks/zonawa",
      "events": ["message.received", "message.sent"],
      "is_active": true
    }
  ]
  ```

### C. Revocar Webhook
* **Endpoint:** `DELETE /crm-api/v1/webhooks/:id`
* **Response (204 No Content):** {}

---

## 4. Estructura de Eventos Enviados al CRM

Cada evento enviado al webhook del CRM se firma en la cabecera `X-ZonaWa-Signature` calculando un HMAC SHA-256 del cuerpo de la petición con el `secret` del webhook.

### Evento: `message.received` (Cliente envía mensaje)
```json
{
  "event": "message.received",
  "timestamp": "2026-07-18T05:15:10Z",
  "data": {
    "message_id": "msg-uuid-999",
    "whatsapp_number_id": "whatsapp-number-uuid",
    "customer_phone": "573000000000",
    "customer_name": "Juan Perez",
    "text": "Hola, necesito soporte"
  }
}
```

### Evento: `message.sent` (Bot o Agente responde)
```json
{
  "event": "message.sent",
  "timestamp": "2026-07-18T05:15:15Z",
  "data": {
    "message_id": "msg-uuid-1000",
    "whatsapp_number_id": "whatsapp-number-uuid",
    "customer_phone": "573000000000",
    "sender": "bot",
    "text": "Entendido. Un asesor te atenderá pronto."
  }
}
```

---

## Requirements

### Requirement: Autenticación de API Key de CRM
El endpoint expuesto SHALL requerir un token Bearer válido, cuyo hash SHA-256 coincida con un registro activo en la tabla `crm_api_keys`.

#### Scenario: Petición sin token o con token inválido
- **WHEN** El CRM realiza una llamada HTTP al API sin la cabecera Authorization o con una clave incorrecta
- **THEN** El API responde con estado HTTP 401 Unauthorized y un mensaje de error explicativo.

### Requirement: Envío de Mensajes por el Puente de WhatsApp
El API de CRM SHALL actuar como puente en tiempo real para enviar mensajes de WhatsApp a través de la Evolution API conectada al número seleccionado.

#### Scenario: CRM envía un mensaje válido
- **WHEN** El CRM realiza una llamada POST a `/crm-api/v1/messages/send` con un número de WhatsApp activo e información de destino
- **THEN** El API reenvía el mensaje a Evolution API, registra la salida en la base de datos y retorna el ID del mensaje.

### Requirement: Despacho de Eventos mediante Webhook
El orquestador de webhooks SHALL despachar de forma asíncrona un evento POST al CRM cuando se reciba o envíe un mensaje en una conversación relacionada.

#### Scenario: Recepción de mensaje de un cliente de WhatsApp
- **WHEN** Evolution API notifica un mensaje entrante y este es guardado en la base de datos
- **THEN** Se detectan los webhooks del usuario y se despacha el evento `message.received` firmado con HMAC SHA-256.
