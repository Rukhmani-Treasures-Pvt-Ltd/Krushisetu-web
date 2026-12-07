# Krushisetu backend

Django + Django REST Framework API, with PostgreSQL for data and Redis for caching.

| Part       | Version | Runs on                          |
| ---------- | ------- | -------------------------------- |
| Python     | 3.15    | Windows (`backend/.venv`)        |
| Django     | 6.1     | Windows                          |
| DRF        | 3.18    | Windows                          |
| PostgreSQL | 18      | WSL Ubuntu, `localhost:5432`     |
| Redis      | 8       | WSL Ubuntu, `localhost:6379`     |

WSL forwards `localhost`, so Django on Windows reaches both services as if they were local.

## First-time setup

1. **Python packages** (from `backend/` in PowerShell):

   ```powershell
   py -3.15 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

2. **Settings:** copy `.env.example` to `.env` and replace both `change-me` values with long random strings.

3. **PostgreSQL and Redis:** open an **Ubuntu** terminal and run:

   ```bash
   sudo bash /mnt/c/Users/Pranav/Documents/GitHub/Krushisetu-web/backend/scripts/setup-wsl-services.sh
   ```

   This installs both services, starts them at WSL boot, and creates the database user and database named in `.env`.

4. **Database tables** (back in PowerShell, in `backend/`):

   ```powershell
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py createsuperuser
   ```

## Every day

1. Open an Ubuntu terminal and leave it open. WSL shuts down when nothing is using it, and PostgreSQL and Redis stop with it.
2. Start the API:

   ```powershell
   .\.venv\Scripts\Activate.ps1
   python manage.py runserver
   ```

3. Check http://localhost:8000/api/health/. It should report `"database": "ok"` and `"cache": "ok"`.

The admin site is at http://localhost:8000/admin/. The React app (http://localhost:5173) is allowed to call the API through CORS.

## Layout

```
backend/
  config/      project settings, root URLs
  core/        first app (health check for now)
  scripts/     setup-wsl-services.sh
  .env         local secrets (not committed)
```
