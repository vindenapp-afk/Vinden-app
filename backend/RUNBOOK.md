# How to Run Hatch Locally

## 1. Prerequisites

- **Docker** running (for Postgres, Redis, MinIO)
- **Node.js 22+**
- **Expo Go** app on your physical Android/iOS device (or an emulator)

---

## 2. Find Your LAN IP

Physical devices can't reach `localhost`. Find your machine's LAN IP — you'll use it in several places below.

```bash
# Windows
ipconfig   # look for "IPv4 Address" under your Wi-Fi adapter (e.g. 192.168.0.101)

# macOS / Linux
ifconfig | grep "inet "   # or: ip addr show
```

---

## 3. Start Infrastructure

```bash
docker compose -f infra/docker/docker-compose.yml up -d
```

This starts Postgres (:5433), two Redis instances (:6379, :6380), MinIO (:9000/:9001), and Mailhog (:8025).

### Create the MinIO upload bucket (first time only)

```bash
# Get the MinIO container ID
docker ps --filter "ancestor=minio/minio:latest" -q

# Create bucket and set public read access
docker exec <CONTAINER_ID> sh -c "mc alias set local http://localhost:9000 minioadmin minioadmin && mc mb local/hatch-uploads && mc anonymous set download local/hatch-uploads"
```

> The bucket must exist or uploads will fail with `NoSuchBucket`. The anonymous download policy lets the app display uploaded images (avatars, etc.) without presigned GET URLs.

---

## 4. Configure `.env`

Copy `.env.example` to `.env` and update these values with your LAN IP:

```env
# Replace localhost with your LAN IP so the phone can reach MinIO.
# The IP is baked into presigned S3 URLs (part of the signature),
# so it must be reachable from the device.
S3_ENDPOINT=http://<YOUR_LAN_IP>:9000
```

Fill in the Clerk keys from the [Clerk Dashboard](https://dashboard.clerk.com/):

```env
CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

### Clerk Webhooks (optional)

The backend has **just-in-time user provisioning**: when a new user signs in, the auth guard creates their DB row automatically by fetching from the Clerk API. This means **you do not need ngrok or a webhook tunnel for local dev**.

The webhook flow still works and is the source of truth in production. If you want to set it up locally (e.g. to test `user.updated`/`user.deleted` events):

1. Start a tunnel: `ngrok http 3000`
2. In Clerk Dashboard > Webhooks, add endpoint: `https://<NGROK_URL>/api/v1/webhooks/clerk`
3. Subscribe to: `user.created`, `user.updated`, `user.deleted`
4. Copy the signing secret to `.env`: `CLERK_WEBHOOK_SECRET=whsec_...`

---

## 5. Start the Backend

```bash
npm install
npx prisma generate
npx prisma migrate dev
npm run dev
```

The API is at `http://localhost:3000/api/v1` (or `http://<YOUR_LAN_IP>:3000/api/v1` from the phone).

---

## 6. Start the Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env` with your LAN IP:

```env
EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:3000/api/v1
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
```

Then start the dev server:

```bash
npx expo start
```

Scan the QR code with Expo Go on your device, or press `a` for Android emulator / `i` for iOS simulator.

---

## 7. Test the Flow

1. Open the app — you should see the sign-in screen.
2. Tap **Sign in with Google**.
3. After Google auth completes, the app redirects through `/oauth-native-callback` and lands on the **onboarding flow** (for new users) or the **home feed** (for already-onboarded users).
4. Walk through onboarding: name, avatar upload, role, interests, communities.

### Troubleshooting

|The Problem | Fix |
|---|---|
| `User not yet synced` / 401 after sign-in | Should not happen with JIT provisioning. Check that `CLERK_SECRET_KEY` in `.env` is correct (the backend fetches from Clerk API). |
| Avatar upload fails with `NoSuchBucket` | Run the MinIO bucket creation command from step 3. |
| Avatar upload fails with `Connection refused` / `localhost:9000` | `S3_ENDPOINT` in `.env` still has `localhost`. Change to your LAN IP and restart the backend. |
| Uploaded avatar doesn't display | Set anonymous download on the bucket: `mc anonymous set download local/hatch-uploads` |
| `SocketException: Connection reset` on `/auth/me` | Transient network flake on Wi-Fi. Retry or check the backend is running. |
| LAN IP changed (DHCP) | Update `S3_ENDPOINT` in root `.env` and `EXPO_PUBLIC_API_URL` in `frontend/.env`, restart both servers. |

### Reset a user for fresh onboarding

```sql
-- Connect to local Postgres
PGPASSWORD=hatch_dev psql -h localhost -p 5433 -U hatch -d hatch

-- Reset a specific user
UPDATE users SET is_onboarding_complete = false, onboarding_step = 0, account_status = 'pending_onboarding' WHERE primary_email = 'user@example.com';

-- Or delete a user entirely (cascades all related data)
DELETE FROM users WHERE primary_email = 'user@example.com';
```
