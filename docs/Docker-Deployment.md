# KrushiSetu — Docker and Live Site Setup

**Status:** built and tested on the development computer (21 December 2026). Not on a live server yet.
**Covers:** what every Docker file does, line by line; how the live site starts and answers a visitor; every setting; the small code changes made for the live site; the commands to use on the server.
**Files:** `frontend/Dockerfile`, `frontend/Caddyfile`, `backend/Dockerfile`, `backend/config/gunicorn.py`, `docker-compose.prod.yml`, `deploy/postgres-init.sh`, `.env.production.example`, two `.dockerignore` files, `.gitattributes`, `.gitignore`. Small changes in `backend/config/settings.py`, `backend/core/views.py`, `backend/content/views.py` and `backend/requirements.txt`.

---

## 1. Summary

On your computer you start the website with `npm run dev` and Django with `runserver`. Those are for development only: they are slow, have no HTTPS and stop when you close the window. The live site needs something stronger.

**Docker** packs each part of the site into its own closed box, called a **container**. One command starts all the boxes together, on any server, always the same way.

| Box | Program inside | Its job |
|---|---|---|
| **web** | Caddy | Receives every visitor. Does HTTPS, sends the React website and the photos, and passes `/api` on to Django |
| **backend** | Django with gunicorn | The API: login, listings, payments, admin panel data |
| **migrate** | Django, runs once | Checks the settings and updates the database tables before the backend starts |
| **scheduler** | Django, in a loop | Saves boost counts every 5 minutes and removes old sign-in tokens once a day |
| **db** | PostgreSQL 18 | Stores users, listings, payments and everything else |
| **redis** | Redis 8 | Stores short-lived things: login codes, request limits, boost counts |

Only the **web** box can be reached from the internet. The database and Redis are on a private network with no internet at all.

---

## 2. Words used in this document

| Word | Simple meaning |
|---|---|
| **Image** | A packed, ready-to-run copy of a program. Like an app installer |
| **Container** | An image that is running. Like the installed, open app |
| **Dockerfile** | The recipe that makes an image, one step per line |
| **Docker Compose** | The tool that starts many containers together, from one file |
| **Volume** | A safe folder for data. It stays when a container is deleted or replaced |
| **Network** | A private line between containers. Containers on different networks can't talk to each other |
| **Port** | A numbered door on a computer. 80 is http, 443 is https |
| **Proxy** | A program that receives a request and passes it on to another program |
| **Environment variable** | A setting given to a program from outside, such as a password |
| **Health check** | A question Docker asks again and again: "are you working?" |
| **Root** | The administrator user of Linux, who may do everything |
| **Header** | Extra information sent along with a page. The browser reads it, the visitor doesn't see it |
| **Migration** | A Django step that adds or changes database tables |

---

## 3. How one visit works

- **The visitor** opens your domain. The request arrives at the **web** box on port 443 (HTTPS).
- **Caddy** looks at the address and picks one of three ways.
- **`/api/...`** goes to Django. Django checks who the visitor is, reads the database or Redis, and answers with data.
- **`/media/...`** is an uploaded photo. Caddy sends the file itself, without Django, so it is fast.
- **Everything else** is the React website. Caddy sends the built files.

### What each feature does, and where it is

| Feature | What it does | Why you need it | Where |
|---|---|---|---|
| **HTTPS** | Gets a free certificate and renews it by itself | The padlock. Passwords and payments travel encrypted | `Caddyfile` line 16 |
| **One domain** | Website and API share one address | Simpler and safer; no cross-site settings needed | `Caddyfile` 31-74 |
| **Script protection** | The browser loads only your files, Google sign-in and Razorpay | A script from a hacker's site can't run | `Caddyfile` line 59 |
| **Private database** | The database has no door to the internet | Nobody outside can even try a password | `docker-compose.prod.yml` 167-168 |
| **Automatic tables** | Updates the tables on each start | No forgotten `migrate` command | `docker-compose.prod.yml` 95-102 |
| **Scheduler** | Runs small jobs by itself | Boost numbers in reports stay right | `docker-compose.prod.yml` 105-122 |
| **Health checks** | Test the main parts every 10 to 30 seconds | Boxes start in the right order, and problems are visible | `healthcheck` lines |
| **Automatic restart** | Starts a crashed box again | The site recovers without you | `docker-compose.prod.yml` line 11 |
| **Memory limits** | Give each box a maximum | One box can't take the whole server down | `mem_limit` lines |
| **Limited user** | Django doesn't run as administrator | A hacker who gets in can do much less | `backend/Dockerfile` 10 and 21 |

---

## 4. How the site starts

You type `docker compose up -d --build --wait`. The boxes start in this order:

- **db and redis** start first.
- **migrate** runs when the database is healthy. An unsafe setting or a failed table update stops everything here.
- **backend and scheduler** start after migrate has finished without an error and Redis is healthy.
- **web** starts last, when the backend is healthy. So visitors never reach a half-started site.

---

## 5. The website image: `frontend/Dockerfile`

**Goal:** turn the React source code into a small, fast website image. It has two stages. The first builds the site; the second keeps only the result.

In all code below, the numbers on the left are the line numbers in the real file. Lines that start with `#` are only notes for people; the computer skips them.

```code
 1  # Krushisetu website: builds the React app and serves it with Caddy, which also handles HTTPS
 2  # and passes /api on to Django (see Caddyfile).
 3  FROM node:22-alpine AS build
 4  WORKDIR /app
 5  COPY package.json package-lock.json ./
 6  RUN npm ci --no-audit --no-fund
 7  COPY . .
 8  RUN npm run build
 9
10  FROM caddy:2-alpine
11  COPY Caddyfile /etc/caddy/Caddyfile
12  COPY --from=build /app/dist /srv/site
```

| Lines | What it does | Why |
|---|---|---|
| 3 | `FROM` picks the starting image: Node.js 22 on Alpine, a very small Linux. `AS build` gives this stage a name | Node is needed to build React |
| 4 | `WORKDIR` creates the folder `/app` and works in it | Everything has one clear place |
| 5 | `COPY` brings in only the two package lists | Docker remembers finished steps. If the lists didn't change, line 6 is skipped and the build is much faster |
| 6 | `RUN npm ci` installs the exact versions in `package-lock.json`. The two options switch off extra messages | The server gets the same versions as your computer |
| 7 | Copies the rest of the website code | `.dockerignore` keeps `.env`, `node_modules` and `dist` out |
| 8 | Builds the site into the folder `dist` | The browser gets small, compact files |
| 10 | A second `FROM` starts a new, clean stage with Caddy | Node and your source code are left behind. The final image is about 94 MB |
| 11 | Puts the web server settings where Caddy looks for them | See section 6 |
| 12 | `--from=build` takes only `dist` from the first stage | Only the finished website goes live |

---

## 6. The front door: `frontend/Caddyfile`

**Goal:** Caddy is the only program visitors talk to. This file tells it what to do with each address.

### General settings and the main site

```code
 1  # The live site's front door. SITE_DOMAIN, ACME_EMAIL and HSTS_SECONDS come from docker-compose.prod.yml.
 2  {
 3      email {$ACME_EMAIL}
 4      admin off
 5  }
 6
 7  # Container health check only: not published outside the container.
 8  http://127.0.0.1:2020 {
 9      respond 200
10  }
11
12  www.{$SITE_DOMAIN} {
13      redir https://{$SITE_DOMAIN}{uri} permanent
14  }
15
16  {$SITE_DOMAIN} {
17      # Visitors' login tokens and cookies are hidden from this log by Caddy.
18      log {
19          output stdout
20          format json
21      }
22      encode zstd gzip
23      header -Server
24
25      # 5 photos of 5 MB each, plus the form around them.
26      request_body {
27          max_size 30MB
28      }
```

| Lines | What it does | Why |
|---|---|---|
| 2-5 | Settings for Caddy itself. `email` is for certificate messages; `admin off` closes Caddy's remote control | Nobody can change the web server while it runs |
| 8-10 | A tiny page on port 2020 that always answers "200 OK". `127.0.0.1` means only the box itself can open it | Docker's health check uses it |
| 12-14 | Sends `www.yourdomain` to `yourdomain`. `{uri}` keeps the page the visitor asked for | One official address |
| 16 | `{$SITE_DOMAIN}` is replaced by your domain from `.env`. Caddy then gets the HTTPS certificate and sends http to https by itself | No certificate work for you |
| 18-21 | Writes each visit to the log as JSON. Caddy hides login tokens and cookies in it | You can see visits and errors, but the log leaks no sign-ins |
| 22 | Compresses answers with zstd or gzip | Pages load faster on mobile data |
| 23 | Removes the `Server` header | Doesn't tell visitors which program runs |
| 26-28 | Refuses anything bigger than 30 MB | 5 photos of 5 MB fit. Giant uploads can't fill the server |

### API and photos

```code
30      # Django sets its own security headers on these answers.
31      handle /api/* {
32          reverse_proxy backend:8000
33      }
34
35      # Uploaded photos. The policy stops a file from ever running as a page.
36      handle_path /media/* {
37          root * /srv/media
38          header {
39              Cache-Control "public, max-age=604800"
40              Content-Security-Policy "default-src 'none'; sandbox"
41              X-Content-Type-Options nosniff
42              Strict-Transport-Security "max-age={$HSTS_SECONDS}; includeSubDomains"
43          }
44          file_server
45      }
```

| Lines | What it does | Why |
|---|---|---|
| 31-33 | Every address starting with `/api/` goes to `backend:8000`. `backend` is the name of the Django box | Django answers all data requests. Caddy adds the visitor's real IP address |
| 36 | `handle_path` handles `/media/...` and cuts `/media` off the front | The files are stored without that word |
| 37 | The photo folder. It is shared with the backend box, but read-only here | Caddy can show photos, never change them |
| 38-39 | The browser keeps a photo for 604800 seconds = 7 days | Faster, and less traffic |
| 40 | "Load nothing, run nothing" | Even a trick file can't act as a web page |
| 41 | The browser must not guess the file type | Stops a fake image from being treated as code |
| 42 | Use only HTTPS for this site | See line 51 below |
| 44 | Sends the file | A missing photo gives 404 |

### The React website

```code
47      # The React app.
48      handle {
49          root * /srv/site
50          header {
51              Strict-Transport-Security "max-age={$HSTS_SECONDS}; includeSubDomains"
52              X-Content-Type-Options nosniff
53              X-Frame-Options DENY
54              Referrer-Policy strict-origin-when-cross-origin
55              # allow-popups: the Google sign-in window must be able to answer our page.
56              Cross-Origin-Opener-Policy same-origin-allow-popups
57              Permissions-Policy "camera=(), microphone=(), geolocation=()"
58              # Only our own files, Google sign-in and the Razorpay checkout may load.
59              Content-Security-Policy "default-src 'self'; script-src 'self' https://accounts.google.com https://checkout.razorpay.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data: blob: https://*.razorpay.com; font-src 'self' data:; connect-src 'self' https://accounts.google.com https://*.razorpay.com; frame-src https://accounts.google.com https://*.razorpay.com; form-action 'self' https://*.razorpay.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
60          }
61
62          # Built files have a hash in their name, so they never change. A missing one is a 404,
63          # not the home page, or the browser would try to run HTML as a script.
64          @built path /assets/*
65          handle @built {
66              header Cache-Control "public, max-age=31536000, immutable"
67              file_server
68          }
69          handle {
70              header Cache-Control no-cache
71              try_files {path} /index.html
72              file_server
73          }
74      }
75
76      # Our own short pages for a missing file or a restarting server.
77      handle_errors {
78          header Cache-Control no-store
79          respond "{err.status_code} {err.status_text}"
80      }
81  }
```

| Lines | What it does | Why |
|---|---|---|
| 48-49 | `handle` without an address means "everything else". The files are in `/srv/site` | These are the files built in section 5 |
| 50-51 | **HSTS:** the browser refuses plain http for this many seconds | Nobody can move a visitor to an unsafe connection |
| 52 | No guessing of file types | Same as line 41 |
| 53 | No other site may show yours in a frame | Stops hidden-button tricks (clickjacking) |
| 54 | Other sites see only your domain, not the full page address | Protects your visitors' privacy |
| 56 | Keeps other windows separate, but lets a pop-up we opened answer | The Google sign-in window needs this |
| 57 | Camera, microphone and location are switched off | The site doesn't use them, so nothing else may |
| 59 | **Content-Security-Policy:** the full list of places the page may load from | A strong protection against foreign scripts. See the next table |
| 64 | `@built` is a name for addresses under `/assets/` | Used in line 65 |
| 65-68 | Built files are kept for 31536000 seconds = 1 year | Their names change when their content changes, so an old copy is never wrong. A missing one gives 404 |
| 69-70 | All other pages: the browser asks for a new version each time | After an update, visitors get the new site at once |
| 71 | `try_files`: send the file if it exists, otherwise `index.html` | `/explore` is not a real file. React opens the right page |
| 72 | Sends the file | The page appears |
| 77-80 | A short text for errors, such as "404 Not Found". It is never stored | Visitors see a clean message while the server restarts |

**Line 59, part by part:**

| Part | Allows |
|---|---|
| `default-src 'self'` | Only your own site, unless another part says more |
| `script-src` | Scripts from your site, Google sign-in and the Razorpay checkout |
| `style-src` | Your styles, inline styles (the site uses them) and Google's |
| `img-src` | Your pictures, photo previews (`data:`, `blob:`) and Razorpay's |
| `font-src` | Your own fonts |
| `connect-src` | Data requests to your site, Google sign-in and Razorpay |
| `frame-src` | The Google and Razorpay windows inside your page |
| `form-action` | Forms may be sent only to your site and Razorpay |
| `object-src 'none'` | No old plug-ins |
| `base-uri 'self'` | Nobody can redirect the page's own links |
| `frame-ancestors 'none'` | Same as line 53, for newer browsers |

> If you add a new outside service later (for example Google Analytics or a map), add its address to line 59. Otherwise the browser blocks it.

---

## 7. The Django image: `backend/Dockerfile`

**Goal:** an image with Python, your packages and your backend code, running as a limited user.

```code
 1  # Krushisetu API (Django + gunicorn). Settings come from the environment, never from this image.
 2  FROM python:3.15-slim
 3
 4  ENV PYTHONDONTWRITEBYTECODE=1 \
 5      PYTHONUNBUFFERED=1 \
 6      PIP_NO_CACHE_DIR=1 \
 7      PIP_DISABLE_PIP_VERSION_CHECK=1
 8
 9  # The app runs as this user, which can write only to /app/media (and /tmp).
10  RUN useradd --uid 10001 --no-create-home --home-dir /tmp --shell /usr/sbin/nologin app
11
12  WORKDIR /app
13  COPY requirements.txt .
14  RUN pip install -r requirements.txt
15
16  COPY . .
17  RUN python -m compileall -q . \
18   && mkdir media \
19   && chown app:app media
20
21  USER app
22  EXPOSE 8000
23  CMD ["gunicorn", "--config", "config/gunicorn.py", "config.wsgi:application"]
```

| Lines | What it does | Why |
|---|---|---|
| 2 | Starts from Python 3.15. `slim` leaves out what isn't needed | Smaller, with fewer things to attack |
| 4 | `PYTHONDONTWRITEBYTECODE`: Python saves no cache files while running | The box is read-only |
| 5 | `PYTHONUNBUFFERED`: messages go to the log at once | You see an error when it happens |
| 6-7 | pip keeps no downloads and doesn't look for its own updates | Smaller image, fewer messages |
| 10 | Creates the user `app` (number 10001) with no home folder and no login | Django doesn't run as administrator |
| 12 | Works in the folder `/app` | One clear place |
| 13-14 | Copies the package list first, then installs the packages | Docker reuses this until the list changes, so builds are fast |
| 16 | Copies the backend code | `.dockerignore` keeps `.env` and uploads out |
| 17 | Prepares the Python files in advance | Faster start |
| 18-19 | Creates `media` and gives it to the user `app` | The only project folder the program can write to |
| 21 | From here on, everything runs as `app` | See line 10 |
| 22 | Notes that the program uses port 8000. It does **not** open the port to the internet | Information for people and tools |
| 23 | The command that starts the box: gunicorn, with its settings file and your Django project | `runserver` is not made for a live site |

### What stays out: `.dockerignore`

```code
 1  # Never copied into the image: secrets, uploads and local files.
 2  .env
 3  .env.*
 4  .venv/
 5  media/
 6  staticfiles/
 7  **/__pycache__/
 8  **/*.pyc
 9  **/*.log
10  **/tests/
11  **/tests.py
12  Dockerfile
13  .dockerignore
14  .git*
15  README.md
16  scripts/
```

| Lines | Kept out | Why |
|---|---|---|
| 2-3 | `.env` files | **The most important lines.** They hold your live Razorpay keys. Whoever gets the image must not get the keys |
| 4 | `.venv` | Your Windows packages don't work in Linux |
| 5-6 | Uploads and collected files | Data belongs in a volume, not in an image |
| 7-9 | Cache files and logs | Not needed |
| 10-11 | Tests | Not needed on the live site |
| 12-16 | Docker files, Git files, the README and the WSL scripts | Not needed to run the site |

`frontend/.dockerignore` does the same for the website: `.env`, `node_modules`, `dist`, Docker files, Git files and the README.

---

## 8. The Django server: `backend/config/gunicorn.py`

**Goal:** gunicorn is the program that runs Django for many visitors at once. This file sets how many, and when to restart.

```code
 1  """gunicorn settings for the live site (used by backend/Dockerfile)."""
 2  import os
 3
 4  bind = '0.0.0.0:8000'
 5  workers = int(os.environ.get('GUNICORN_WORKERS', 3))
 6  # Threads, so a phone uploading photos over a slow connection does not hold a whole worker.
 7  worker_class = 'gthread'
 8  threads = int(os.environ.get('GUNICORN_THREADS', 4))
 9  timeout = 60
10  graceful_timeout = 25       # finish running requests before a restart (compose waits 30 s)
11  keepalive = 5
12  # Restart each worker now and then, at different moments, so memory never creeps up.
13  max_requests = 2000
14  max_requests_jitter = 300
15  worker_tmp_dir = '/dev/shm'
16  # Caddy writes the access log. Errors go to the container log.
17  accesslog = None
18  errorlog = '-'
```

| Lines | What it does | Why |
|---|---|---|
| 2 | Loads Python's `os`, to read settings from outside | Used in lines 5 and 8 |
| 4 | Listens on port 8000 for the other boxes | Caddy sends requests here. Not open to the internet |
| 5 | 3 workers (3 copies of Django). `GUNICORN_WORKERS` in `.env` can change it | Suits a server with 2 processor cores |
| 7-8 | Each worker has 4 threads, so 3 x 4 = 12 requests at the same time | A farmer uploading photos on a slow connection doesn't block others |
| 9 | A worker that hangs for 60 seconds is restarted | One stuck worker can't stay stuck |
| 10 | On a restart, running requests get 25 seconds to finish | Visitors aren't cut off in the middle |
| 11 | A connection stays open 5 seconds for the next request | Faster than opening a new one each time |
| 13-14 | A worker restarts after 2000 requests, plus a random 0 to 300 | Memory doesn't build up, and workers don't all restart together |
| 15 | Small working files go to memory instead of disk | Faster, and the disk is read-only |
| 17 | No visit log here | Caddy already writes one |
| 18 | Errors go to the box's log (`-` means "the screen") | `docker compose logs` shows them |

---

## 9. All boxes together: `docker-compose.prod.yml`

**Goal:** one file that describes the complete live site.

### Shared rules

```code
 8  name: krushisetu
 9
10  x-common: &common
11    restart: unless-stopped
12    init: true
13    security_opt: ["no-new-privileges:true"]
14    logging:
15      driver: json-file
16      options: { max-size: 10m, max-file: "5" }
17
18  x-django: &django
19    <<: *common
20    image: ${IMAGE_PREFIX:-krushisetu}-backend:${IMAGE_TAG:-latest}
21    env_file: .env
22    # These always win over .env, so a wrong line there cannot open up the live site.
23    environment:
24      DJANGO_DEBUG: "False"
25      OTP_RETURN_CODE: "False"
26      DJANGO_ALLOWED_HOSTS: ${SITE_DOMAIN:?set SITE_DOMAIN in .env}
27      CORS_ALLOWED_ORIGINS: https://${SITE_DOMAIN}
28      CSRF_TRUSTED_ORIGINS: https://${SITE_DOMAIN}
29      DJANGO_NUM_PROXIES: "1"
30      DJANGO_SSL_REDIRECT: "True"
31      DJANGO_HSTS_SECONDS: ${HSTS_SECONDS:-3600}
32      DB_HOST: db
33      DB_PORT: "5432"
34      REDIS_URL: redis://redis:6379/0
35      POSTGRES_ADMIN_PASSWORD: ""     # the app never needs the administrator password
36    read_only: true
37    tmpfs: ["/tmp:size=512m"]
38    cap_drop: [ALL]
```

| Lines | What it does | Why |
|---|---|---|
| 8 | The project name; all boxes and volumes start with `krushisetu` | Easy to recognise |
| 10 | `&common` saves the block below under a name, to use it again | Written once, used by every box |
| 11 | Restart after a crash or a server reboot, unless you stopped it yourself | The site comes back by itself |
| 12 | Adds a tiny helper as the first program | Boxes stop quickly and cleanly |
| 13 | A program can never gain more rights than it started with | Security |
| 14-16 | Each box keeps at most 5 log files of 10 MB = 50 MB | Logs can't fill the disk |
| 18-19 | `&django` is a second shared block; `<<: *common` puts the first one inside it | Used by backend, migrate and scheduler |
| 20 | The image name. `:-` means "if not set, use this" | Later, `IMAGE_TAG` lets you go back to an older version |
| 21 | Reads your settings and keys from `.env` | Secrets stay out of this file |
| 23 | Settings listed here win over `.env` | A wrong line in `.env` can't switch these protections off |
| 24 | Debug mode off | Debug pages would show your code to visitors |
| 25 | Never send the login code back to the browser | Otherwise anyone could sign in as anyone |
| 26 | Django answers only for your domain. `:?` stops with a clear message if it is empty | Blocks requests with a fake domain |
| 27-28 | Only pages from your own site may call the API from a browser | Other sites can't use it through your visitors |
| 29 | Exactly 1 proxy (Caddy) stands in front | Django trusts the IP from Caddy, not one a visitor invents |
| 30-31 | https only, and for how long the browser remembers it | Same idea as `Caddyfile` line 51 |
| 32-34 | The addresses of the database and Redis. `db` and `redis` are the names of their boxes | Boxes find each other by name |
| 35 | Hides the database administrator password from Django | The app never needs it |
| 36 | The whole box is read-only | A hacker can't change your code |
| 37 | `/tmp` is a 512 MB workspace in memory | Large photo uploads wait here |
| 38 | Takes away all special system rights | Security |

### web: the front door

```code
41    web:
42      <<: *common
43      image: ${IMAGE_PREFIX:-krushisetu}-web:${IMAGE_TAG:-latest}
44      build: ./frontend
45      ports:
46        - "80:80"
47        - "443:443"
48        - "443:443/udp"
49      environment:
50        SITE_DOMAIN: ${SITE_DOMAIN}
51        ACME_EMAIL: ${ACME_EMAIL:?set ACME_EMAIL in .env}
52        HSTS_SECONDS: ${HSTS_SECONDS:-3600}
53      volumes:
54        - caddy_data:/data        # the HTTPS certificates
55        - caddy_config:/config
56        - media:/srv/media:ro
57      networks: [front]
58      read_only: true
59      cap_drop: [ALL]
60      cap_add: [NET_BIND_SERVICE]
61      mem_limit: 256m
62      depends_on:
63        backend: { condition: service_healthy }
64      healthcheck:
65        test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:2020"]
66        interval: 30s
67        timeout: 5s
68        start_period: 10s
```

| Lines | What it does | Why |
|---|---|---|
| 41-42 | The box is called `web` and uses the shared rules | See lines 10-16 |
| 43-44 | The image name, built from `frontend/Dockerfile` | See section 5 |
| 45-48 | Opens port 80 (http), 443 (https) and 443/udp (the newer HTTP/3) | **The only open ports in the whole file** |
| 49-52 | Gives the Caddyfile its three values | It never gets your Razorpay or database passwords |
| 53-55 | Certificates and Caddy's own data are kept in volumes | No new certificate at each restart; there is a limit on how many you may request |
| 56 | The photos; `:ro` means read-only | Caddy only shows them |
| 57 | Only on the `front` network | It can't reach the database |
| 58-60 | Read-only, no special rights except one: using ports below 1024 | Ports 80 and 443 need that one right |
| 61 | At most 256 MB of memory | It used about 21 MB in the test |
| 62-63 | Starts when the backend is healthy | No visitor sees a half-started site |
| 64-68 | Opens the test page every 30 seconds and waits 5 seconds at most. Failures in the first 10 seconds don't count | Docker knows whether Caddy works |

### backend: Django

```code
70    backend:
71      <<: *django
72      build: ./backend
73      volumes: ["media:/app/media"]
74      networks: [front, data]
75      mem_limit: 1536m
76      stop_grace_period: 30s
77      depends_on:
78        migrate: { condition: service_completed_successfully }
79        redis: { condition: service_healthy }
80      healthcheck:
81        # Also checks the database and Redis (backend/core/views.py).
82        test:
83          - CMD
84          - python
85          - -c
86          - |
87            import os, urllib.request as u
88            u.urlopen(u.Request('http://127.0.0.1:8000/api/health/', headers={'Host': os.environ['DJANGO_ALLOWED_HOSTS']}), timeout=8)
89        interval: 30s
90        timeout: 10s
91        start_period: 60s
92        start_interval: 3s
```

| Lines | What it does | Why |
|---|---|---|
| 70-72 | Uses the Django block; built from `backend/Dockerfile` | See section 7 |
| 73 | Uploaded photos go to the `media` volume | They stay when you update the site |
| 74 | On both networks | It talks to Caddy, Google and Razorpay (`front`), and to the database and Redis (`data`) |
| 75 | At most 1.5 GB of memory | It used about 194 MB in the test |
| 76 | Gets 30 seconds to stop | Longer than the 25 seconds in `gunicorn.py`, so requests can finish |
| 77-79 | Starts after migrate succeeded and Redis is healthy | It needs both |
| 80-88 | A small Python program opens `/api/health/`. It sends your domain as the host, because Django refuses other names | This tests Django, the database and Redis in one go |
| 89-90 | Every 30 seconds, at most 10 seconds each | A steady check without much work |
| 91-92 | In the first 60 seconds it asks every 3 seconds | The site opens sooner |

### migrate: prepares the database

```code
 94    # Runs once per deploy, before the backend starts: checks the settings, then updates the tables.
 95    migrate:
 96      <<: *django
 97      restart: "no"
 98      command: ["sh", "-c", "python manage.py check && python manage.py migrate --noinput"]
 99      networks: [data]
100      mem_limit: 512m
101      depends_on:
102        db: { condition: service_healthy }
```

| Lines | What it does | Why |
|---|---|---|
| 95-96 | Uses the same Django image | No extra image needed |
| 97 | Doesn't restart | It should run once and finish |
| 98 | First checks the settings, then updates the tables. `&&` means "only if the first one worked". `--noinput` asks no questions | An unsafe setting stops the start before anything is changed |
| 99-100 | Private network only, at most 512 MB | It doesn't need the internet |
| 101-102 | Waits until the database is healthy | It can't work without it |

### scheduler: small jobs

```code
104    # Every 5 minutes: boost counts from Redis into the database. Once a day: expired sign-in tokens out.
105    scheduler:
106      <<: *django
107      command:
108        - sh
109        - -c
110        - |
111          n=0
112          while true; do
113            python manage.py flush_boost_counts
114            [ $$((n % 288)) -eq 0 ] && python manage.py flushexpiredtokens
115            n=$$((n + 1))
116            sleep 300
117          done
118      networks: [data]
119      mem_limit: 512m
120      depends_on:
121        migrate: { condition: service_completed_successfully }
122        redis: { condition: service_healthy }
```

| Lines | What it does | Why |
|---|---|---|
| 105-106 | Uses the same Django image | No extra image needed |
| 107-110 | Runs the small script below with the Linux shell `sh` | No separate timer program is needed |
| 111 | Starts counting at 0 | Used in line 114 |
| 112 | Repeats forever | The jobs never end |
| 113 | Moves the "how often was this boost shown" counts from Redis to the database | Reports keep these numbers for good |
| 114 | Every 288th round, deletes expired sign-in tokens. 288 x 5 minutes = 24 hours. It also runs on the first round | The token table doesn't grow forever |
| 115 | Adds 1 to the count. `$$` is how Compose writes a normal `$` | Used in line 114 |
| 116 | Waits 300 seconds = 5 minutes | Keeps the work light |
| 117 | End of the loop; goes back to line 112 | The next round begins |
| 118-119 | Private network only, at most 512 MB | These jobs don't need the internet |
| 120-122 | Starts after migrate succeeded and Redis is healthy | It needs both |

### db: PostgreSQL

```code
124    db:
125      <<: *common
126      image: postgres:18-trixie
127      command: postgres -c shared_buffers=512MB -c effective_cache_size=1536MB -c work_mem=8MB -c maintenance_work_mem=128MB -c random_page_cost=1.1
128      environment:
129        POSTGRES_PASSWORD: ${POSTGRES_ADMIN_PASSWORD:?set POSTGRES_ADMIN_PASSWORD in .env}
130        DB_NAME: ${DB_NAME:-krushisetu}
131        DB_USER: ${DB_USER:-krushisetu}
132        DB_PASSWORD: ${DB_PASSWORD:?set DB_PASSWORD in .env}
133        TZ: Asia/Kolkata
134      volumes:
135        - db_data:/var/lib/postgresql
136        - ./deploy/postgres-init.sh:/docker-entrypoint-initdb.d/init.sh:ro
137      networks: [data]
138      shm_size: 256m
139      mem_limit: 2560m
140      stop_grace_period: 60s
141      healthcheck:
142        # -h: only true once the real server is up, not during the first-time setup.
143        test: ["CMD-SHELL", "pg_isready -q -h 127.0.0.1 -U $$DB_USER -d $$DB_NAME"]
144        interval: 10s
145        timeout: 5s
146        retries: 10
147        start_period: 60s
148        start_interval: 2s
```

| Lines | What it does | Why |
|---|---|---|
| 124-126 | The official PostgreSQL 18 image, on Debian Linux | Same main version as on your computer |
| 127 | Memory settings. `shared_buffers`: 512 MB for often-used data. `effective_cache_size`: how much memory PostgreSQL may count on in total. `work_mem`: 8 MB for each sort. `maintenance_work_mem`: 128 MB for upkeep. `random_page_cost`: tells it that the disk is fast (SSD) | Chosen for an 8 GB server |
| 128-129 | The administrator password. The start stops if it is empty | Nobody runs a database without a password |
| 130-132 | Name, user and password for the site's own database | Used by the script in section 10 |
| 133 | Indian time in the database box | Easier to read |
| 134-135 | The data lives in the volume `db_data` | **This is your most important data** |
| 136 | Puts our script where PostgreSQL runs it on its very first start | See section 10 |
| 137 | Private network only | Not reachable from the internet |
| 138 | 256 MB of shared working memory | Docker's normal 64 MB can be too little for big queries |
| 139 | At most 2.5 GB of memory | Leaves room for the other boxes |
| 140 | Gets 60 seconds to stop | Everything is saved safely |
| 141-148 | Asks "do you accept connections?" every 10 seconds, and every 2 seconds while starting. It is unhealthy after 10 failures in a row | `-h 127.0.0.1` is answered only by the real server, not during the first setup |

### redis: short-lived data

```code
150    # Holds login codes, limits and boost counts: saved to disk, and never drops keys when full.
151    redis:
152      <<: *common
153      image: redis:8-alpine
154      command: redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy noeviction
155      volumes: ["redis_data:/data"]
156      networks: [data]
157      mem_limit: 896m
158      healthcheck:
159        test: ["CMD-SHELL", "redis-cli ping | grep -q PONG"]
160        interval: 10s
161        timeout: 5s
162        start_interval: 2s
163        start_period: 20s
```

| Lines | What it does | Why |
|---|---|---|
| 151-153 | The official Redis 8 image | Same main version as on your computer |
| 154 | `--appendonly yes` saves changes to disk. `--maxmemory 512mb` is the limit. `noeviction` means: when full, refuse new data instead of silently deleting old data | A login code or a boost count must never just disappear |
| 155 | The data lives in the volume `redis_data` | Survives a restart |
| 156 | Private network only | Not reachable from the internet |
| 157 | At most 896 MB | More than 512 MB, because saving needs extra room for a moment |
| 158-163 | Sends `ping` every 10 seconds and expects the answer `PONG` | Docker knows whether Redis works |

### Networks and volumes

```code
165  networks:
166    front:
167    data:
168      internal: true      # no way in or out to the internet
169
170  volumes:
171    caddy_data:
172    caddy_config:
173    media:
174    db_data:
175    redis_data:
```

| Lines | What it does | Why |
|---|---|---|
| 165-166 | `front`: connects web and backend, with internet | Visitors, Google and Razorpay |
| 167-168 | `data`: connects backend, migrate, scheduler, db and redis. `internal: true` cuts it off from the internet | The database is hidden |
| 170-175 | The five volumes: certificates, Caddy's own data, photos, database, Redis | They stay when boxes are replaced |

> `docker compose down` stops the site and **keeps** the volumes. `docker compose down -v` **deletes all your data**. Never add `-v` on the live server.

---

## 10. First database setup: `deploy/postgres-init.sh`

**Goal:** give the site its own database user, who isn't the administrator. PostgreSQL runs this script by itself, only once, when the database is new.

```code
 1  #!/bin/bash
 2  # Runs once, when the database volume is new: the site signs in to PostgreSQL as an ordinary user
 3  # that owns only its own database, not as the "postgres" administrator.
 4  set -euo pipefail
 5
 6  psql --username postgres --set ON_ERROR_STOP=1 \
 7       --set name="$DB_NAME" --set user="$DB_USER" --set password="$DB_PASSWORD" <<'SQL'
 8  CREATE ROLE :"user" LOGIN PASSWORD :'password';
 9  CREATE DATABASE :"name" OWNER :"user";
10  REVOKE CONNECT ON DATABASE :"name" FROM PUBLIC;
11  SQL
```

| Lines | What it does | Why |
|---|---|---|
| 1 | Run this file with the `bash` shell | Linux needs to know which program reads it |
| 4 | Stop at the first error or missing value | An error is noticed at once |
| 6 | Opens PostgreSQL as the administrator `postgres`; stops on any SQL error | Only the administrator may create users |
| 7 | Hands over the three values from `.env`. Everything up to the word `SQL` in line 11 is sent to the database | No password is written in this file |
| 8 | Creates the site's user with its password | Django signs in as this user |
| 9 | Creates the site's database, owned by that user | Django can create its tables there |
| 10 | Other ordinary users can't open this database | Security |
| 11 | End of the SQL part | Closes line 7 |

**Why it matters:** if someone ever found a hole in the site and could run SQL, they would be an ordinary user. They couldn't create new database users or run programs on the database box.

---

## 11. The settings: `.env.production.example`

**Goal:** an empty form with every setting of the live site. On the server you copy it to `.env` and fill it in. The filled-in file stays on the server and never goes to GitHub.

```code
 1  # Settings of the live site. On the server: copy this file to ".env" (next to docker-compose.prod.yml),
 2  # fill it in, and run "chmod 600 .env". Never commit the filled-in file.
 3  #
 4  # Make each secret with:  openssl rand -hex 32
 5  # Use only letters, numbers, - and _ in secrets: Docker Compose gives "$" a special meaning.
 6
 7  # Lets you type "docker compose ..." without "-f docker-compose.prod.yml".
 8  COMPOSE_FILE=docker-compose.prod.yml
 9
10  # The domain without https:// or www. Its DNS A records (with and without www) must point to the server.
11  # Add no AAAA (IPv6) record: visitors over IPv6 would all share one address, and so one rate limit.
12  SITE_DOMAIN=
13  # Let's Encrypt writes here if a certificate has a problem.
14  ACME_EMAIL=
15  # How long browsers refuse plain http, in seconds. Keep one hour for the first days, then one year: 31536000
16  HSTS_SECONDS=3600
17
18  DJANGO_SECRET_KEY=
19
20  # PostgreSQL. The two passwords are set when the database is first created; changing them here later
21  # does not change them in the database.
22  DB_NAME=krushisetu
23  DB_USER=krushisetu
24  DB_PASSWORD=
25  POSTGRES_ADMIN_PASSWORD=
26
27  # Text messages: the console sender only writes the code to the log, so nobody receives it.
28  # Set the real provider before opening the site.
29  SMS_BACKEND=accounts.sms.ConsoleSmsBackend
30
31  # Google sign-in: add https://<domain> to the client's "Authorized JavaScript origins".
32  GOOGLE_CLIENT_ID=
33
34  # "razorpay" takes real money, "simulator" charges nothing (every purchase succeeds for free).
35  PAYMENT_GATEWAY=razorpay
36  RAZORPAY_KEY_ID=
37  RAZORPAY_KEY_SECRET=
38  RAZORPAY_WEBHOOK_SECRET=
```

| Line | Setting | What to put there | If it is empty or wrong |
|---|---|---|---|
| 8 | `COMPOSE_FILE` | Leave as it is | You must type `-f docker-compose.prod.yml` each time |
| 12 | `SITE_DOMAIN` | Your domain, without `https://` and `www` | The site refuses to start |
| 14 | `ACME_EMAIL` | An email address you read | The site refuses to start |
| 16 | `HSTS_SECONDS` | `3600` in the first days, later `31536000` (1 year) | One hour is used |
| 18 | `DJANGO_SECRET_KEY` | A new secret (command below). It signs the login tokens | Django doesn't start. If you change it later, everyone is signed out |
| 22-23 | `DB_NAME`, `DB_USER` | Leave as they are | Don't empty them: Django couldn't open the database |
| 24 | `DB_PASSWORD` | A new secret | The site refuses to start |
| 25 | `POSTGRES_ADMIN_PASSWORD` | Another new secret | The site refuses to start |
| 29 | `SMS_BACKEND` | The SMS provider, once it is connected | With the value shown here, **nobody receives a login code**. It is only written to the log |
| 32 | `GOOGLE_CLIENT_ID` | From Google Cloud Console | The Google button is hidden |
| 35 | `PAYMENT_GATEWAY` | `razorpay` for real money | `simulator` gives credits and boosts away for free |
| 36-37 | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | From the Razorpay dashboard | Nobody can pay |
| 38 | `RAZORPAY_WEBHOOK_SECRET` | The same secret you type in the Razorpay webhook page | Payments of users who close the page early aren't confirmed automatically |

Make each secret with `openssl rand -hex 32`. Protect the file with `chmod 600 .env`, so only its owner can read it.

### The two Git helper files

| File | What it does |
|---|---|
| `.gitignore` (`/.env`) | Git doesn't upload the filled-in `.env` |
| `.gitattributes` | Keeps Linux line endings in the script, the Dockerfiles and the Caddyfile. With Windows line endings, the script would fail on the server |

---

## 12. Changes in the Django code

### The health page: `check`, `ping_database`, `ping_cache`, `health`

```code
10  log = logging.getLogger(__name__)
11
12
13  def check(probe):
14      try:
15          probe()
16          return 'ok'
17      except Exception as error:  # report any failure as text instead of a 500
18          log.error('Health check failed: %s', error)
19          # Anyone can open this page: on the live site the details (host, user names) stay in the log.
20          return f'error: {error}' if settings.DEBUG else 'error'
21
22
23  def ping_database():
24      with connection.cursor() as cursor:
25          cursor.execute('SELECT 1')
26
27
28  def ping_cache():
29      cache.set('health', 'ok', 10)
30      if cache.get('health') != 'ok':
31          raise RuntimeError('value not read back')
32
33
34  @api_view(['GET'])
35  @permission_classes([AllowAny])
36  def health(request):
37      """Confirms the API can reach PostgreSQL and Redis."""
38      services = {'database': check(ping_database), 'cache': check(ping_cache)}
39      healthy = all(state == 'ok' for state in services.values())
40      return Response({'status': 'ok' if healthy else 'error', **services}, status=200 if healthy else 503)
```

| Lines | Function | What it does |
|---|---|---|
| 10 | - | Prepares the log for this file (**new**) |
| 13-16 | `check(probe)` | Runs one test. If it works, the answer is `ok` |
| 17-18 | `check(probe)` | If the test fails, the reason goes to the log (**new**) |
| 20 | `check(probe)` | On your computer the page shows the full reason; on the live site only `error` (**new**) |
| 23-25 | `ping_database()` | Sends the smallest possible question to PostgreSQL |
| 28-31 | `ping_cache()` | Saves a small value in Redis for 10 seconds and reads it back |
| 34-37 | `health(request)` | The page `/api/health/`. Anyone may open it, without signing in |
| 38 | `health(request)` | Runs both tests |
| 39-40 | `health(request)` | Answers 200 if everything works, otherwise 503. Docker's health check uses this number |

**Why it was changed:** the page used to show everyone the real error text, such as the database host and user name.

### Counting blog readers: `viewer(request)`

```code
46  def viewer(request):
47      """Who is reading: the account, or the IP address for guests."""
48      if request.user.is_authenticated:
49          return f'u{request.user.pk}'
50      # Not REMOTE_ADDR: behind the live site's web server that is the same address for everyone.
51      return IpScopedThrottle().get_ident(request)
```

| Lines | What it does |
|---|---|
| 46-47 | The function answers one question: who is reading this post? |
| 48-49 | A signed-in reader is counted by account number |
| 50-51 | A guest is counted by the real IP address that Caddy passes on (**changed**) |

**Why it was changed:** behind Caddy, the old way saw Caddy's address for every guest. A thousand guests in one day would have counted as one reader.

### Errors in the log: `LOGGING`

```code
357  if not DEBUG:
358      LOGGING = {
359          'version': 1,
360          'disable_existing_loggers': False,
361          'formatters': {'line': {'format': '{asctime} {levelname} {name}: {message}', 'style': '{'}},
362          'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'line'}},
363          'root': {'handlers': ['console'], 'level': 'WARNING'},
364          # Replaces Django's own handlers (they print only while DEBUG is on, or send email).
365          'loggers': {'django': {'handlers': ['console'], 'level': 'WARNING', 'propagate': False}},
366      }
```

| Lines | What it does |
|---|---|
| 357 | Only on the live site (when debug mode is off) |
| 358-360 | Starts the log settings (format version 1) and keeps the existing logs working |
| 361 | One line looks like this: time, level, part of the program, message |
| 362 | Sends the lines to the box's log |
| 363 | For the whole program: warnings and errors, not everyday messages |
| 365 | The same for Django's own messages, written once and not twice |

**Why it was added:** with debug mode off, Django wrote nothing useful about a "500 server error". You would have known that something broke, but not what.

### Packages: `requirements.txt`

| Line | Change | Why |
|---|---|---|
| 11 | Added `gunicorn` 27.0.1, not on Windows | Runs Django on the live site. It works only on Linux and similar systems |
| 12 | `pyarrow` is fixed to version 26.0.1 | The server gets the version you already use |

---

## 13. Commands on the server

Run these in the main project folder on the server.

| Command | What it does | When |
|---|---|---|
| `cp .env.production.example .env` | Makes your settings file | Once |
| `chmod 600 .env` | Only the owner can read it | Once |
| `docker compose up -d --build --wait` | Builds and starts everything, and waits until it is healthy | First start and every update |
| `docker compose run --rm backend python manage.py load_places` | Loads states, districts and talukas | Once |
| `docker compose run --rm backend python manage.py createsuperuser` | Makes the first staff account | Once |
| `docker compose ps` | Shows every box and its health | To check |
| `docker compose logs -f backend` | Shows Django's errors live (`Ctrl+C` to leave) | When something is wrong |
| `docker compose restart backend` | Restarts Django only | Rarely |
| `docker compose down` | Stops the site and keeps the data | Maintenance |

## 14. What was tested, and what is still open

**Tested on 21 December 2026** with a throwaway copy (test passwords, no real payments), which was removed afterwards:

- The whole site starts healthy from an empty database.
- 27 of 27 browser checks passed in Chrome: guest, buyer, farmer and staff pages, a profile photo, the Google button, the Razorpay window, and a foreign script being blocked.
- A photo upload works, and the data survives a full stop and start.
- When the database stops, the health page reports it without showing details, and the site recovers when the database is back.
- A faked visitor address is ignored, and the login code isn't sent back to the browser.
- All 334 backend tests passed.

**Not tested yet, because it needs your domain, server or accounts:** a real HTTPS certificate, a real Google sign-in and a real Razorpay payment on the live site. `load_places` was not run inside the containers either.

**Still to be done before visitors can use the site:**

- **SMS provider:** without it nobody can receive a login code.
- **Backups:** the volumes survive restarts, but not a lost server. The backup script is a later step of the plan.
- **Razorpay webhook:** add it in the Razorpay dashboard.
- **DNS:** A records for the domain and for `www`, and no AAAA record.

## 15. If something goes wrong

| What you see | Likely reason | What to do |
|---|---|---|
| "set SITE_DOMAIN in .env" | An empty setting | Fill it in and start again |
| `migrate` ends with an error | An unsafe setting or a failed table update | `docker compose logs migrate` |
| The browser warns about the certificate | The domain doesn't point to the server yet, or port 80 or 443 is closed | Check the DNS records and the firewall, then `docker compose logs web` |
| "502 Bad Gateway" | Django is restarting or has stopped | `docker compose ps`, then `docker compose logs backend` |
| "Server Error (500)" | An error in Django | The details are in `docker compose logs backend` |
| A new script or map doesn't load | The Content-Security-Policy blocks it | Add its address to `frontend/Caddyfile`, line 59 |
| Database password error after changing `.env` | The password in the database didn't change with it | Put the old one back, or change it in PostgreSQL too |
| A changed setting has no effect | The boxes still run with the old one | Run `docker compose up -d` again |
