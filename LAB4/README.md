# SIA Laboratory Activity 4

## Run the project

1. Start MySQL (MySQL90) and ensure `role_login_db` is initialized.
2. Start Redis/Memurai or Docker Redis. For Memurai, open Services and start the `Memurai` service.
3. Open a terminal in this folder.
4. Run:

   ```bash
   npm install
   npm start
   ```

5. Open `http://localhost:3000/login.html`.

## Redis verification

```powershell
Test-NetConnection 127.0.0.1 -Port 6379
"C:\Program Files\Memurai\memurai-cli.exe" ping
```

The CLI should return `PONG`. If Redis is unavailable, the server remains usable and Socket.IO broadcasts fall back to local server events.

## Required test accounts

Register these accounts through the login page or Postman:

- Admin: `admin@lab.com` / `admin123`
- User: `maria@lab.com` / `user123`

Promote the admin in MySQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@lab.com';
```

## Extra features included

- Password strength validation: uppercase letter, number, and at least 8 characters.
- Staff-only route: `GET /api/staff/data`.
- Delete announcement: `DELETE /api/announcements/:id`.
