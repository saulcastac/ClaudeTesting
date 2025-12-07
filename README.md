# Bot de WhatsApp para Reservas de Pádel

Bot automatizado para gestionar reservas de canchas de pádel a través de WhatsApp, con sincronización bidireccional entre Google Calendar y Playtomic.

## Características

- 📱 **WhatsApp Business API** (Twilio) - Interfaz conversacional para usuarios
- 📅 **Google Calendar** - Sistema de tracking de reservas (4 canchas)
- 🎾 **Playtomic** - Sincronización automática con Playtomic Manager
- 🔄 **Sincronización Bidireccional** - Calendar ↔️ Playtomic cada 15 minutos
- 🗄️ **Base de Datos PostgreSQL** - Persistencia de datos
- 👤 **Dashboard Manager** - Panel para gestionar conversaciones que necesiten intervención humana
- 🤖 **Automatización Puppeteer** - Creación/cancelación de reservas en Playtomic

## Funcionalidades del Bot

1. ✅ Consultar disponibilidad de canchas
2. ✅ Crear reservas (60-120 minutos)
3. ✅ Ver reservas activas
4. ✅ Cancelar reservas
5. ✅ Recordatorios automáticos
6. ✅ Transferencia a manager humano

## Arquitectura

```
┌─────────────────┐
│   WhatsApp      │
│   (Usuario)     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Twilio API     │
│   (Webhook)     │
└────────┬────────┘
         │
         ▼
┌─────────────────────────────────┐
│     Express Server              │
│  - Webhook Controller           │
│  - Manager API                  │
│  - Conversation Handler         │
└────┬─────────────────────┬──────┘
     │                     │
     ▼                     ▼
┌─────────────┐    ┌──────────────┐
│  Booking    │    │  Sync        │
│  Service    │    │  Service     │
└──┬───────┬──┘    └──┬────────┬──┘
   │       │          │        │
   ▼       ▼          ▼        ▼
┌─────┐ ┌─────────┐ ┌─────┐ ┌──────────┐
│ GCal│ │Playtomic│ │ GCal│ │Playtomic │
└─────┘ └─────────┘ └─────┘ └──────────┘
   │         │
   └────┬────┘
        ▼
   ┌──────────┐
   │PostgreSQL│
   └──────────┘
```

## Requisitos Previos

- Node.js >= 18.0.0
- PostgreSQL
- Cuenta de Twilio con WhatsApp Business API
- Proyecto de Google Cloud con Calendar API habilitada
- Credenciales de Playtomic Manager

## Instalación

### 1. Clonar el repositorio

```bash
git clone <repository-url>
cd whatsapp-padel-booking-bot
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar variables de entorno

Copia el archivo `.env.example` a `.env` y configura todas las variables:

```bash
cp .env.example .env
```

Edita el archivo `.env` con tus credenciales:

```env
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/padel_booking?schema=public"

# Twilio
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886

# Google Calendar
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REFRESH_TOKEN=your_refresh_token

# Calendar IDs (4 canchas)
CALENDAR_ID_CANCHA_1=calendar1@group.calendar.google.com
CALENDAR_ID_CANCHA_2=calendar2@group.calendar.google.com
CALENDAR_ID_CANCHA_3=calendar3@group.calendar.google.com
CALENDAR_ID_CANCHA_4=calendar4@group.calendar.google.com

# Playtomic
PLAYTOMIC_EMAIL=your_playtomic_manager_email
PLAYTOMIC_PASSWORD=your_playtomic_manager_password
PLAYTOMIC_CLUB_ID=your_club_id

# Manager Dashboard
MANAGER_USERNAME=admin
MANAGER_PASSWORD=change_this_password
```

### 4. Configurar Google Calendar API

1. Ve a [Google Cloud Console](https://console.cloud.google.com/)
2. Crea un nuevo proyecto o selecciona uno existente
3. Habilita la API de Google Calendar
4. Crea credenciales OAuth 2.0
5. Descarga las credenciales y obtén el refresh token

Para obtener el refresh token, usa este script:

```bash
# TODO: Agregar script de autenticación OAuth
```

### 5. Configurar base de datos

```bash
# Generar cliente Prisma
npm run prisma:generate

# Ejecutar migraciones
npm run prisma:migrate

# Seed inicial (crear canchas)
npx ts-node src/scripts/seed-db.ts
```

### 6. Configurar Twilio Webhook

1. Ve a tu [Twilio Console](https://console.twilio.com/)
2. Navega a Messaging > Settings > WhatsApp Sandbox (o tu número de producción)
3. Configura el webhook de mensajes entrantes:
   ```
   https://tu-dominio.com/webhook/whatsapp
   ```
4. Método: POST

### 7. Ejecutar el bot

**Desarrollo:**
```bash
npm run dev
```

**Producción:**
```bash
npm run build
npm start
```

## Scripts Disponibles

```bash
# Desarrollo
npm run dev              # Ejecuta el servidor en modo desarrollo

# Producción
npm run build            # Compila TypeScript
npm start                # Ejecuta el servidor compilado

# Prisma
npm run prisma:generate  # Genera el cliente Prisma
npm run prisma:migrate   # Ejecuta migraciones
npm run prisma:studio    # Abre Prisma Studio

# Sincronización manual
npm run sync             # Ejecuta sincronización manual Calendar <-> Playtomic
```

## Uso del Bot

### Flujo de Usuario

1. **Inicio**: Usuario envía "Hola" por WhatsApp
2. **Menú**: Bot muestra opciones disponibles
3. **Selección**: Usuario elige opción (1-5)
4. **Conversación**: Bot guía al usuario paso a paso
5. **Confirmación**: Bot confirma la acción realizada

### Comandos

- `hola` / `menu` / `ayuda` - Mostrar menú principal
- `1` - Ver disponibilidad
- `2` - Hacer una reserva
- `3` - Ver mis reservas
- `4` - Cancelar una reserva
- `5` / `manager` / `humano` - Hablar con el manager

### Ejemplo de Conversación

```
Usuario: Hola
Bot: ¡Hola! 👋 Bienvenido al sistema de reservas de pádel...
     1️⃣ Ver disponibilidad
     2️⃣ Hacer una reserva
     ...

Usuario: 2
Bot: 📅 ¿Para qué día quieres reservar?
     Puedes escribir: "hoy", "mañana", o una fecha (DD/MM/YYYY)

Usuario: mañana
Bot: Escribe el número de la cancha que prefieres (1-4):

Usuario: 1
Bot: ⏰ Horarios disponibles para Cancha 1:
     1. 08:00
     2. 09:00
     ...

Usuario: 3
Bot: ⏱️ ¿Cuánto tiempo necesitas?
     1. 60 minutos
     2. 90 minutos
     3. 120 minutos

Usuario: 1
Bot: ✅ ¡Reserva confirmada!
     📍 Cancha: Cancha 1
     📅 Fecha: 08/12/2025
     ⏰ Hora: 10:00
     ...
```

## Manager Dashboard API

El bot incluye una API REST para que el manager pueda ver y gestionar conversaciones.

### Autenticación

Todas las rutas requieren Basic Authentication:

```bash
Authorization: Basic base64(username:password)
```

### Endpoints

#### 1. Ver conversaciones que necesitan atención

```bash
GET /api/conversations/flagged
```

Respuesta:
```json
[
  {
    "id": "conv_123",
    "userId": "user_456",
    "status": "NEEDS_HUMAN",
    "flagReason": "Solicitado por el usuario",
    "user": {
      "phoneNumber": "+525512345678",
      "name": "Juan Pérez"
    },
    "messages": [...]
  }
]
```

#### 2. Ver todas las conversaciones

```bash
GET /api/conversations?status=ACTIVE&limit=50&offset=0
```

#### 3. Ver detalles de una conversación

```bash
GET /api/conversations/:conversationId
```

#### 4. Enviar mensaje a un usuario

```bash
POST /api/conversations/:conversationId/message
Content-Type: application/json

{
  "message": "Hola, soy el manager. ¿En qué puedo ayudarte?"
}
```

#### 5. Resolver conversación

```bash
POST /api/conversations/:conversationId/resolve
Content-Type: application/json

{
  "resolvedBy": "Juan Manager"
}
```

#### 6. Ver reservas

```bash
GET /api/bookings?startDate=2025-12-07&courtId=court-1&status=CONFIRMED
```

#### 7. Ver estadísticas

```bash
GET /api/stats
```

Respuesta:
```json
{
  "totalBookings": 150,
  "activeBookings": 25,
  "flaggedConversations": 3,
  "totalUsers": 75,
  "recentSyncs": [...]
}
```

### Ejemplo de uso con curl

```bash
# Ver conversaciones flagged
curl -X GET http://localhost:3000/api/conversations/flagged \
  -u admin:password

# Enviar mensaje a usuario
curl -X POST http://localhost:3000/api/conversations/conv_123/message \
  -u admin:password \
  -H "Content-Type: application/json" \
  -d '{"message": "Hola, ¿cómo puedo ayudarte?"}'
```

## Sincronización Automática

El bot ejecuta una sincronización bidireccional cada 15 minutos (configurable en `SYNC_SCHEDULE`):

### Calendar → Playtomic
- Detecta reservas nuevas en Google Calendar
- Crea la reserva en Playtomic Manager (vía Puppeteer)
- Actualiza la base de datos con el ID de Playtomic

### Playtomic → Calendar
- Detecta reservas nuevas en Playtomic
- Crea el evento en Google Calendar
- Guarda en la base de datos

### Sincronización Manual

```bash
npm run sync
```

## Deployment a Cloud

### Railway / Render / Fly.io

1. Crear cuenta en la plataforma
2. Conectar repositorio de GitHub
3. Configurar variables de entorno
4. Agregar PostgreSQL addon
5. Deploy automático

### Docker (Opcional)

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build
CMD ["npm", "start"]
```

### Variables de Entorno en Producción

Asegúrate de configurar:
- `DATABASE_URL` - PostgreSQL connection string
- Todas las variables de `.env.example`
- `NODE_ENV=production`

## Troubleshooting

### Puppeteer no funciona

Si Puppeteer no puede ejecutarse en tu servidor:

```bash
# Instalar dependencias de Chrome en Linux
apt-get update && apt-get install -y \
    wget \
    ca-certificates \
    fonts-liberation \
    libappindicator3-1 \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libgdk-pixbuf2.0-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    xdg-utils
```

### Los selectores de Playtomic cambiaron

Los selectores CSS en `playtomic.service.ts` pueden cambiar si Playtomic actualiza su interfaz. Necesitarás:

1. Inspeccionar el HTML de Playtomic Manager
2. Actualizar los selectores en el código
3. Probar con `headless: false` para debugging

### Base de datos no conecta

Verifica:
- PostgreSQL está corriendo
- `DATABASE_URL` es correcta
- El usuario tiene permisos

## Próximas Funcionalidades

- [ ] Sistema de pagos (Stripe/MercadoPago)
- [ ] Notificaciones de recordatorio (1 hora antes)
- [ ] Panel web de administración (React)
- [ ] Soporte para múltiples idiomas
- [ ] Reportes y analytics
- [ ] Integración con más plataformas de reservas

## Licencia

MIT

## Soporte

Para problemas o preguntas:
- Abre un issue en GitHub
- Contacta al equipo de desarrollo

---

Desarrollado con ❤️ para gestión de canchas de pádel
