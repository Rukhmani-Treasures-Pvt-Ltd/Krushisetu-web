# KrushiSetu — Docker and Live Site Setup

**Status:** built and tested on the development computer (21 December 2026; Caddy made a limited user on 22 December). Not on a live server yet.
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
| **HTTPS** | Gets a free certificate and renews it by itself | The padlock. Passwords and payments travel encrypted | `Caddyfile` line 34 |
| **One domain** | Website and API share one address | Simpler and safer; no cross-site settings needed | `Caddyfile` 49-92 |
| **Script protection** | The browser loads only your files, Google sign-in and Razorpay | A script from a hacker's site can't run | `Caddyfile` line 77 |
| **Private database** | The database has no door to the internet | Nobody outside can even try a password | `docker-compose.prod.yml` 165-166 |
| **Automatic tables** | Updates the tables on each start | No forgotten `migrate` command | `docker-compose.prod.yml` 93-100 |
| **Scheduler** | Runs small jobs by itself | Boost numbers in reports stay right | `docker-compose.prod.yml` 103-120 |
| **Health checks** | Test the main parts every 10 to 30 seconds | Boxes start in the right order, and problems are visible | `healthcheck` lines |
| **Automatic restart** | Starts a crashed box again | The site recovers without you | `docker-compose.prod.yml` line 11 |
| **Memory limits** | Give each box a maximum | One box can't take the whole server down | `mem_limit` lines |
| **Limited users** | Neither Django nor Caddy runs as administrator | A hacker who gets in can do much less | `backend/Dockerfile` 10 and 23, `frontend/Dockerfile` 14-20 |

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
 3  FROM node:26-alpine AS build
 4  WORKDIR /app
 5  COPY package.json package-lock.json ./
 6  RUN npm ci --no-audit --no-fund
 7  COPY . .
 8  RUN npm run build
 9
10  FROM caddy:2-alpine
11  # Security fixes released since the Caddy image was made; then a limited user for Caddy, who owns
12  # only its certificate folders (/data, /config).
13  RUN apk upgrade --no-cache \
14   && addgroup -S -g 10002 caddy \
15   && adduser -S -D -H -u 10002 -G caddy caddy \
16   && mkdir -p /data/caddy /config/caddy \
17   && chown -R caddy:caddy /data /config
18  COPY Caddyfile /etc/caddy/Caddyfile
19  COPY --from=build /app/dist /srv/site
20  USER caddy
```

| Lines | What it does | Why |
|---|---|---|
| 3 | `FROM` picks the starting image: Node.js 22 on Alpine, a very small Linux. `AS build` gives this stage a name | Node is needed to build React |
| 4 | `WORKDIR` creates the folder `/app` and works in it | Everything has one clear place |
| 5 | `COPY` brings in only the two package lists | Docker remembers finished steps. If the lists didn't change, line 6 is skipped and the build is much faster |
| 6 | `RUN npm ci` installs the exact versions in `package-lock.json`. The two options switch off extra messages | The server gets the same versions as your computer |
| 7 | Copies the rest of the website code | `.dockerignore` keeps `.env`, `node_modules` and `dist` out |
| 8 | Builds the site into the folder `dist` | The browser gets small, compact files |
| 10 | A second `FROM` starts a new, clean stage with Caddy | Node and your source code are left behind. The final image is under 100 MB |
| 13 | `apk upgrade` installs the security fixes Alpine released after the Caddy image was made | Fewer known holes than the image as it was published |
| 14-15 | Creates the user `caddy` (number 10002) with no home folder and no password | Caddy doesn't run as administrator |
| 16-17 | Creates the two folders where Caddy keeps certificates and gives them to that user | The only places Caddy can write to |
| 18 | Puts the web server settings where Caddy looks for them | See section 6 |
| 19 | `--from=build` takes only `dist` from the first stage | Only the finished website goes live |
| 20 | From here on, Caddy runs as the user `caddy` | See lines 14-15 |

---

## 6. The front door: `frontend/Caddyfile`

**Goal:** Caddy is the only program visitors talk to. This file tells it what to do with each address.

### General settings and the main site

```code
 1  # The live site's front door. SITE_DOMAIN, ACME_EMAIL and HSTS_SECONDS come from docker-compose.prod.yml.
 2  {
 3      email {$ACME_EMAIL}
 4      admin off
 5      # Caddy runs as a limited user, who can't open ports below 1024. Docker passes the visitors'
 6      # ports 80 and 443 on to these two (docker-compose.prod.yml).
 7      http_port 8080
 8      https_port 8443
 9      # Caddy's own http -> https redirect would add ":8443"; the block below redirects instead.
10      auto_https disable_redirects
11      servers {
12          protocols h1 h2
13      }
14      # Request numbers for the monitoring, per site name (read on port 2021, at the end of this file).
15      metrics {
16          per_host
17      }
18  }
19
20  # Container health check only: not published outside the container.
21  http://127.0.0.1:2020 {
22      respond 200
23  }
24
25  # Plain http: everything goes to https (Let's Encrypt's checks on port 80 still work).
26  http://{$SITE_DOMAIN}, http://www.{$SITE_DOMAIN} {
27      redir https://{host}{uri} 308
28  }
29
30  www.{$SITE_DOMAIN} {
31      redir https://{$SITE_DOMAIN}{uri} permanent
32  }
33
34  {$SITE_DOMAIN} {
35      # Visitors' login tokens and cookies are hidden from this log by Caddy.
36      log {
37          output stdout
38          format json
39      }
40      encode zstd gzip
41      header -Server
42
43      # 5 photos of 5 MB each, plus the form around them.
44      request_body {
45          max_size 30MB
46      }
```

| Lines | What it does | Why |
|---|---|---|
| 2-4 | Settings for Caddy itself. `email` is for certificate messages; `admin off` closes Caddy's remote control | Nobody can change the web server while it runs |
| 7-8 | Caddy listens on ports 8080 (http) and 8443 (https) inside its box. Docker passes the visitors' ports 80 and 443 on to them | A limited user may not open ports below 1024 |
| 10 | Switches off Caddy's own http-to-https redirect | It would send visitors to port 8443; lines 26-28 redirect instead |
| 11-13 | Uses HTTP/1.1 and HTTP/2 only | The newer HTTP/3 would announce port 8443, which isn't open outside |
| 15-17 | Caddy counts requests, errors and answer times, separately for each site name (`per_host`) | The monitoring shows them and sends an email when many requests fail. They are read on port 2021 (last part of this section) |
| 21-23 | A tiny page on port 2020 that always answers "200 OK". `127.0.0.1` means only the box itself can open it | Docker's health check uses it |
| 26-28 | Sends every plain `http://` address to the same address with `https://`. `308` means "moved for good, keep the form data" | Visitors always get the padlock. Let's Encrypt's checks on port 80 still work |
| 30-32 | Sends `www.yourdomain` to `yourdomain`. `{uri}` keeps the page the visitor asked for | One official address |
| 34 | `{$SITE_DOMAIN}` is replaced by your domain from `.env`. Caddy then gets the HTTPS certificate by itself | No certificate work for you |
| 36-39 | Writes each visit to the log as JSON. Caddy hides login tokens and cookies in it | You can see visits and errors, but the log leaks no sign-ins |
| 40 | Compresses answers with zstd or gzip | Pages load faster on mobile data |
| 41 | Removes the `Server` header | Doesn't tell visitors which program runs |
| 44-46 | Refuses anything bigger than 30 MB | 5 photos of 5 MB fit. Giant uploads can't fill the server |

### API and photos

```code
48      # Django sets its own security headers on these answers.
49      handle /api/* {
50          reverse_proxy backend:8000
51      }
52
53      # Uploaded photos. The policy stops a file from ever running as a page.
54      handle_path /media/* {
55          root * /srv/media
56          header {
57              Cache-Control "public, max-age=604800"
58              Content-Security-Policy "default-src 'none'; sandbox"
59              X-Content-Type-Options nosniff
60              Strict-Transport-Security "max-age={$HSTS_SECONDS}; includeSubDomains"
61          }
62          file_server
63      }
```

| Lines | What it does | Why |
|---|---|---|
| 49-51 | Every address starting with `/api/` goes to `backend:8000`. `backend` is the name of the Django box | Django answers all data requests. Caddy adds the visitor's real IP address |
| 54 | `handle_path` handles `/media/...` and cuts `/media` off the front | The files are stored without that word |
| 55 | The photo folder. It is shared with the backend box, but read-only here | Caddy can show photos, never change them |
| 56-57 | The browser keeps a photo for 604800 seconds = 7 days | Faster, and less traffic |
| 58 | "Load nothing, run nothing" | Even a trick file can't act as a web page |
| 59 | The browser must not guess the file type | Stops a fake image from being treated as code |
| 60 | Use only HTTPS for this site | See line 69 below |
| 62 | Sends the file | A missing photo gives 404 |

### The React website

```code
65      # The React app.
66      handle {
67          root * /srv/site
68          header {
69              Strict-Transport-Security "max-age={$HSTS_SECONDS}; includeSubDomains"
70              X-Content-Type-Options nosniff
71              X-Frame-Options DENY
72              Referrer-Policy strict-origin-when-cross-origin
73              # allow-popups: the Google sign-in window must be able to answer our page.
74              Cross-Origin-Opener-Policy same-origin-allow-popups
75              Permissions-Policy "camera=(), microphone=(), geolocation=()"
76              # Only our own files, Google sign-in and the Razorpay checkout may load.
77              Content-Security-Policy "default-src 'self'; script-src 'self' https://accounts.google.com https://checkout.razorpay.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data: blob: https://*.razorpay.com; font-src 'self' data:; connect-src 'self' https://accounts.google.com https://*.razorpay.com; frame-src https://accounts.google.com https://*.razorpay.com; form-action 'self' https://*.razorpay.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
78          }
79
80          # Built files have a hash in their name, so they never change. A missing one is a 404,
81          # not the home page, or the browser would try to run HTML as a script.
82          @built path /assets/*
83          handle @built {
84              header Cache-Control "public, max-age=31536000, immutable"
85              file_server
86          }
87          handle {
88              header Cache-Control no-cache
89              try_files {path} /index.html
90              file_server
91          }
92      }
93
94      # Our own short pages for a missing file or a restarting server.
95      handle_errors {
96          header Cache-Control no-store
97          respond "{err.status_code} {err.status_text}"
98      }
99  }
```

| Lines | What it does | Why |
|---|---|---|
| 66-67 | `handle` without an address means "everything else". The files are in `/srv/site` | These are the files built in section 5 |
| 68-69 | **HSTS:** the browser refuses plain http for this many seconds | Nobody can move a visitor to an unsafe connection |
| 70 | No guessing of file types | Same as line 59 |
| 71 | No other site may show yours in a frame | Stops hidden-button tricks (clickjacking) |
| 72 | Other sites see only your domain, not the full page address | Protects your visitors' privacy |
| 74 | Keeps other windows separate, but lets a pop-up we opened answer | The Google sign-in window needs this |
| 75 | Camera, microphone and location are switched off | The site doesn't use them, so nothing else may |
| 77 | **Content-Security-Policy:** the full list of places the page may load from | A strong protection against foreign scripts. See the next table |
| 82 | `@built` is a name for addresses under `/assets/` | Used in line 83 |
| 83-86 | Built files are kept for 31536000 seconds = 1 year | Their names change when their content changes, so an old copy is never wrong. A missing one gives 404 |
| 87-88 | All other pages: the browser asks for a new version each time | After an update, visitors get the new site at once |
| 89 | `try_files`: send the file if it exists, otherwise `index.html` | `/explore` is not a real file. React opens the right page |
| 90 | Sends the file | The page appears |
| 95-98 | A short text for errors, such as "404 Not Found". It is never stored | Visitors see a clean message while the server restarts |

**Line 77, part by part:**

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
| `frame-ancestors 'none'` | Same as line 71, for newer browsers |

> If you add a new outside service later (for example Google Analytics or a map), add its address to line 77. Otherwise the browser blocks it.

### Numbers for the monitoring

```code
101  # Request numbers for Prometheus (docker-compose.monitoring.yml). Reachable only on Docker's own
102  # networks: this port is never published.
103  http://:2021 {
104      metrics
105  }
```

| Lines | What it does | Why |
|---|---|---|
| 103-104 | A small page on port 2021 with Caddy's request numbers (from lines 15-17). Prometheus reads it every 15 seconds (`docker-compose.monitoring.yml`) | The port is not published, so only containers on the server's own Docker networks can open it |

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
14  # pip itself isn't needed once the packages are in, so it is removed: one program less inside.
15  RUN pip install -r requirements.txt \
16   && pip uninstall -y pip
17
18  COPY . .
19  RUN python -m compileall -q . \
20   && mkdir media \
21   && chown app:app media
22
23  USER app
24  EXPOSE 8000
25  CMD ["gunicorn", "--config", "config/gunicorn.py", "config.wsgi:application"]
```

| Lines | What it does | Why |
|---|---|---|
| 2 | Starts from Python 3.15. `slim` leaves out what isn't needed | Smaller, with fewer things to attack |
| 4 | `PYTHONDONTWRITEBYTECODE`: Python saves no cache files while running | The box is read-only |
| 5 | `PYTHONUNBUFFERED`: messages go to the log at once | You see an error when it happens |
| 6-7 | pip keeps no downloads and doesn't look for its own updates | Smaller image, fewer messages |
| 10 | Creates the user `app` (number 10001) with no home folder and no login | Django doesn't run as administrator |
| 12 | Works in the folder `/app` | One clear place |
| 13, 15 | Copies the package list first, then installs the packages | Docker reuses this until the list changes, so builds are fast |
| 16 | Removes pip itself after the install | Not needed to run the site: one program less that could have holes |
| 18 | Copies the backend code | `.dockerignore` keeps `.env` and uploads out |
| 19 | Prepares the Python files in advance | Faster start |
| 20-21 | Creates `media` and gives it to the user `app` | The only project folder the program can write to |
| 23 | From here on, everything runs as `app` | See line 10 |
| 24 | Notes that the program uses port 8000. It does **not** open the port to the internet | Information for people and tools |
| 25 | The command that starts the box: gunicorn, with its settings file and your Django project | `runserver` is not made for a live site |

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
| 30-31 | https only, and for how long the browser remembers it | Same idea as `Caddyfile` line 69 |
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
45      ports:                      # visitors' port -> Caddy's port inside (frontend/Caddyfile)
46        - "80:8080"
47        - "443:8443"
48      environment:
49        SITE_DOMAIN: ${SITE_DOMAIN}
50        ACME_EMAIL: ${ACME_EMAIL:?set ACME_EMAIL in .env}
51        HSTS_SECONDS: ${HSTS_SECONDS:-3600}
52      volumes:
53        - caddy_data:/data        # the HTTPS certificates
54        - caddy_config:/config
55        - media:/srv/media:ro
56      networks: [front]
57      read_only: true
58      cap_drop: [ALL]
59      mem_limit: 256m
60      depends_on:
61        backend: { condition: service_healthy }
62      healthcheck:
63        test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:2020"]
64        interval: 30s
65        timeout: 5s
66        start_period: 10s
```

| Lines | What it does | Why |
|---|---|---|
| 41-42 | The box is called `web` and uses the shared rules | See lines 10-16 |
| 43-44 | The image name, built from `frontend/Dockerfile` | See section 5 |
| 45-47 | Opens port 80 (http) and 443 (https) to visitors and passes them on to Caddy's ports 8080 and 8443 inside | **The only open ports in the whole file** |
| 48-51 | Gives the Caddyfile its three values | It never gets your Razorpay or database passwords |
| 52-54 | Certificates and Caddy's own data are kept in volumes | No new certificate at each restart; there is a limit on how many you may request |
| 55 | The photos; `:ro` means read-only | Caddy only shows them |
| 56 | Only on the `front` network | It can't reach the database |
| 57-58 | Read-only, and no special system rights at all | Caddy's ports 8080 and 8443 need none |
| 59 | At most 256 MB of memory | It used about 21 MB in the test |
| 60-61 | Starts when the backend is healthy | No visitor sees a half-started site |
| 62-66 | Opens the test page every 30 seconds and waits 5 seconds at most. Failures in the first 10 seconds don't count | Docker knows whether Caddy works |

### backend: Django

```code
68    backend:
69      <<: *django
70      build: ./backend
71      volumes: ["media:/app/media"]
72      networks: [front, data]
73      mem_limit: 1536m
74      stop_grace_period: 30s
75      depends_on:
76        migrate: { condition: service_completed_successfully }
77        redis: { condition: service_healthy }
78      healthcheck:
79        # Also checks the database and Redis (backend/core/views.py).
80        test:
81          - CMD
82          - python
83          - -c
84          - |
85            import os, urllib.request as u
86            u.urlopen(u.Request('http://127.0.0.1:8000/api/health/', headers={'Host': os.environ['DJANGO_ALLOWED_HOSTS']}), timeout=8)
87        interval: 30s
88        timeout: 10s
89        start_period: 60s
90        start_interval: 3s
```

| Lines | What it does | Why |
|---|---|---|
| 68-70 | Uses the Django block; built from `backend/Dockerfile` | See section 7 |
| 71 | Uploaded photos go to the `media` volume | They stay when you update the site |
| 72 | On both networks | It talks to Caddy, Google and Razorpay (`front`), and to the database and Redis (`data`) |
| 73 | At most 1.5 GB of memory | It used about 194 MB in the test |
| 74 | Gets 30 seconds to stop | Longer than the 25 seconds in `gunicorn.py`, so requests can finish |
| 75-77 | Starts after migrate succeeded and Redis is healthy | It needs both |
| 78-86 | A small Python program opens `/api/health/`. It sends your domain as the host, because Django refuses other names | This tests Django, the database and Redis in one go |
| 87-88 | Every 30 seconds, at most 10 seconds each | A steady check without much work |
| 89-90 | In the first 60 seconds it asks every 3 seconds | The site opens sooner |

### migrate: prepares the database

```code
 92    # Runs once per deploy, before the backend starts: checks the settings, then updates the tables.
 93    migrate:
 94      <<: *django
 95      restart: "no"
 96      command: ["sh", "-c", "python manage.py check && python manage.py migrate --noinput"]
 97      networks: [data]
 98      mem_limit: 512m
 99      depends_on:
100        db: { condition: service_healthy }
```

| Lines | What it does | Why |
|---|---|---|
| 93-94 | Uses the same Django image | No extra image needed |
| 95 | Doesn't restart | It should run once and finish |
| 96 | First checks the settings, then updates the tables. `&&` means "only if the first one worked". `--noinput` asks no questions | An unsafe setting stops the start before anything is changed |
| 97-98 | Private network only, at most 512 MB | It doesn't need the internet |
| 99-100 | Waits until the database is healthy | It can't work without it |

### scheduler: small jobs

```code
102    # Every 5 minutes: boost counts from Redis into the database. Once a day: expired sign-in tokens out.
103    scheduler:
104      <<: *django
105      command:
106        - sh
107        - -c
108        - |
109          n=0
110          while true; do
111            python manage.py flush_boost_counts
112            [ $$((n % 288)) -eq 0 ] && python manage.py flushexpiredtokens
113            n=$$((n + 1))
114            sleep 300
115          done
116      networks: [data]
117      mem_limit: 512m
118      depends_on:
119        migrate: { condition: service_completed_successfully }
120        redis: { condition: service_healthy }
```

| Lines | What it does | Why |
|---|---|---|
| 103-104 | Uses the same Django image | No extra image needed |
| 105-108 | Runs the small script below with the Linux shell `sh` | No separate timer program is needed |
| 109 | Starts counting at 0 | Used in line 112 |
| 110 | Repeats forever | The jobs never end |
| 111 | Moves the "how often was this boost shown" counts from Redis to the database | Reports keep these numbers for good |
| 112 | Every 288th round, deletes expired sign-in tokens. 288 x 5 minutes = 24 hours. It also runs on the first round | The token table doesn't grow forever |
| 113 | Adds 1 to the count. `$$` is how Compose writes a normal `$` | Used in line 112 |
| 114 | Waits 300 seconds = 5 minutes | Keeps the work light |
| 115 | End of the loop; goes back to line 110 | The next round begins |
| 116-117 | Private network only, at most 512 MB | These jobs don't need the internet |
| 118-120 | Starts after migrate succeeded and Redis is healthy | It needs both |

### db: PostgreSQL

```code
122    db:
123      <<: *common
124      image: postgres:18-trixie
125      command: postgres -c shared_buffers=512MB -c effective_cache_size=1536MB -c work_mem=8MB -c maintenance_work_mem=128MB -c random_page_cost=1.1
126      environment:
127        POSTGRES_PASSWORD: ${POSTGRES_ADMIN_PASSWORD:?set POSTGRES_ADMIN_PASSWORD in .env}
128        DB_NAME: ${DB_NAME:-krushisetu}
129        DB_USER: ${DB_USER:-krushisetu}
130        DB_PASSWORD: ${DB_PASSWORD:?set DB_PASSWORD in .env}
131        TZ: Asia/Kolkata
132      volumes:
133        - db_data:/var/lib/postgresql
134        - ./deploy/postgres-init.sh:/docker-entrypoint-initdb.d/init.sh:ro
135      networks: [data]
136      shm_size: 256m
137      mem_limit: 2560m
138      stop_grace_period: 60s
139      healthcheck:
140        # -h: only true once the real server is up, not during the first-time setup.
141        test: ["CMD-SHELL", "pg_isready -q -h 127.0.0.1 -U $$DB_USER -d $$DB_NAME"]
142        interval: 10s
143        timeout: 5s
144        retries: 10
145        start_period: 60s
146        start_interval: 2s
```

| Lines | What it does | Why |
|---|---|---|
| 122-124 | The official PostgreSQL 18 image, on Debian Linux | Same main version as on your computer |
| 125 | Memory settings. `shared_buffers`: 512 MB for often-used data. `effective_cache_size`: how much memory PostgreSQL may count on in total. `work_mem`: 8 MB for each sort. `maintenance_work_mem`: 128 MB for upkeep. `random_page_cost`: tells it that the disk is fast (SSD) | Chosen for an 8 GB server |
| 126-127 | The administrator password. The start stops if it is empty | Nobody runs a database without a password |
| 128-130 | Name, user and password for the site's own database | Used by the script in section 10 |
| 131 | Indian time in the database box | Easier to read |
| 132-133 | The data lives in the volume `db_data` | **This is your most important data** |
| 134 | Puts our script where PostgreSQL runs it on its very first start | See section 10 |
| 135 | Private network only | Not reachable from the internet |
| 136 | 256 MB of shared working memory | Docker's normal 64 MB can be too little for big queries |
| 137 | At most 2.5 GB of memory | Leaves room for the other boxes |
| 138 | Gets 60 seconds to stop | Everything is saved safely |
| 139-146 | Asks "do you accept connections?" every 10 seconds, and every 2 seconds while starting. It is unhealthy after 10 failures in a row | `-h 127.0.0.1` is answered only by the real server, not during the first setup |

### redis: short-lived data

```code
148    # Holds login codes, limits and boost counts: saved to disk, and never drops keys when full.
149    redis:
150      <<: *common
151      image: redis:8-alpine
152      command: redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy noeviction
153      volumes: ["redis_data:/data"]
154      networks: [data]
155      mem_limit: 896m
156      healthcheck:
157        test: ["CMD-SHELL", "redis-cli ping | grep -q PONG"]
158        interval: 10s
159        timeout: 5s
160        start_interval: 2s
161        start_period: 20s
```

| Lines | What it does | Why |
|---|---|---|
| 149-151 | The official Redis 8 image | Same main version as on your computer |
| 152 | `--appendonly yes` saves changes to disk. `--maxmemory 512mb` is the limit. `noeviction` means: when full, refuse new data instead of silently deleting old data | A login code or a boost count must never just disappear |
| 153 | The data lives in the volume `redis_data` | Survives a restart |
| 154 | Private network only | Not reachable from the internet |
| 155 | At most 896 MB | More than 512 MB, because saving needs extra room for a moment |
| 156-161 | Sends `ping` every 10 seconds and expects the answer `PONG` | Docker knows whether Redis works |

### Networks and volumes

```code
163  networks:
164    front:
165    data:
166      internal: true      # no way in or out to the internet
167
168  volumes:
169    caddy_data:
170    caddy_config:
171    media:
172    db_data:
173    redis_data:
```

| Lines | What it does | Why |
|---|---|---|
| 163-164 | `front`: connects web and backend, with internet | Visitors, Google and Razorpay |
| 165-166 | `data`: connects backend, migrate, scheduler, db and redis. `internal: true` cuts it off from the internet | The database is hidden |
| 168-173 | The five volumes: certificates, Caddy's own data, photos, database, Redis | They stay when boxes are replaced |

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
 7  # Lets you type "docker compose ..." without "-f docker-compose.prod.yml". The second file is the
 8  # monitoring (Grafana, Prometheus, Loki): to run the site without it, keep only the first.
 9  COMPOSE_FILE=docker-compose.prod.yml:docker-compose.monitoring.yml
10
11  # The domain without https:// or www. Its DNS A records (with and without www) must point to the server.
12  # Add no AAAA (IPv6) record: visitors over IPv6 would all share one address, and so one rate limit.
13  SITE_DOMAIN=
14  # Let's Encrypt writes here if a certificate has a problem.
15  ACME_EMAIL=
16  # How long browsers refuse plain http, in seconds. Keep one hour for the first days, then one year: 31536000
17  HSTS_SECONDS=3600
18
19  DJANGO_SECRET_KEY=
20
21  # PostgreSQL. The two passwords are set when the database is first created; changing them here later
22  # does not change them in the database.
23  DB_NAME=krushisetu
24  DB_USER=krushisetu
25  DB_PASSWORD=
26  POSTGRES_ADMIN_PASSWORD=
27
28  # Text messages: the console sender only writes the code to the log, so nobody receives it.
29  # Set the real provider before opening the site.
30  SMS_BACKEND=accounts.sms.ConsoleSmsBackend
31
32  # Google sign-in: add https://<domain> to the client's "Authorized JavaScript origins".
33  GOOGLE_CLIENT_ID=
34
35  # "razorpay" takes real money, "simulator" charges nothing (every purchase succeeds for free).
36  PAYMENT_GATEWAY=razorpay
37  RAZORPAY_KEY_ID=
38  RAZORPAY_KEY_SECRET=
39  RAZORPAY_WEBHOOK_SECRET=
40
41  # Monitoring (docker-compose.monitoring.yml, docs/Server-Guide.md part 12).
42  # Grafana's login (user "admin") and the read-only database user of the monitoring: openssl rand -hex 32
43  GRAFANA_ADMIN_PASSWORD=
44  MONITORING_DB_PASSWORD=
45  # Who receives the alert emails.
46  ALERT_EMAIL_TO=
47  # The account that sends them. Gmail: your address, and an app password (16 letters, without spaces)
48  # from myaccount.google.com -> Security -> App passwords. Other providers: also set SMTP_HOST.
49  SMTP_USER=
50  SMTP_PASSWORD=
51  # SMTP_HOST=smtp.gmail.com:587
```

| Line | Setting | What to put there | If it is empty or wrong |
|---|---|---|---|
| 9 | `COMPOSE_FILE` | Leave as it is. The second file adds the monitoring; to run the site without it, keep only the first | You must type `-f docker-compose.prod.yml` each time |
| 13 | `SITE_DOMAIN` | Your domain, without `https://` and `www` | The site refuses to start |
| 15 | `ACME_EMAIL` | An email address you read | The site refuses to start |
| 17 | `HSTS_SECONDS` | `3600` in the first days, later `31536000` (1 year) | One hour is used |
| 19 | `DJANGO_SECRET_KEY` | A new secret (command below). It signs the login tokens | Django doesn't start. If you change it later, everyone is signed out |
| 23-24 | `DB_NAME`, `DB_USER` | Leave as they are | Don't empty them: Django couldn't open the database |
| 25 | `DB_PASSWORD` | A new secret | The site refuses to start |
| 26 | `POSTGRES_ADMIN_PASSWORD` | Another new secret | The site refuses to start |
| 30 | `SMS_BACKEND` | The SMS provider, once it is connected | With the value shown here, **nobody receives a login code**. It is only written to the log |
| 33 | `GOOGLE_CLIENT_ID` | From Google Cloud Console | The Google button is hidden |
| 36 | `PAYMENT_GATEWAY` | `razorpay` for real money | `simulator` gives credits and boosts away for free |
| 37-38 | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | From the Razorpay dashboard | Nobody can pay |
| 39 | `RAZORPAY_WEBHOOK_SECRET` | The same secret you type in the Razorpay webhook page | Payments of users who close the page early aren't confirmed automatically |
| 43 | `GRAFANA_ADMIN_PASSWORD` | A new secret: your Grafana password (user `admin`) | The site refuses to start |
| 44 | `MONITORING_DB_PASSWORD` | A new secret, for the monitoring's read-only database user | The site refuses to start |
| 46 | `ALERT_EMAIL_TO` | The address that gets the alert emails | The site refuses to start |
| 49-50 | `SMTP_USER`, `SMTP_PASSWORD` | The account that sends the alerts. Gmail: the address and an app password (Server Guide part 12) | The site refuses to start. A wrong password: no alert emails |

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
| A new script or map doesn't load | The Content-Security-Policy blocks it | Add its address to `frontend/Caddyfile`, line 77 |
| Database password error after changing `.env` | The password in the database didn't change with it | Put the old one back, or change it in PostgreSQL too |
| A changed setting has no effect | The boxes still run with the old one | Run `docker compose up -d` again |
