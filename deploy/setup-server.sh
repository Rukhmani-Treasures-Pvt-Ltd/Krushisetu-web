#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server for the site. Run once, as root, right after buying it:
#
#   bash setup-server.sh <your-user-name>
#
# It is safe to run again. What it does:
#   1. updates the system and turns on automatic security updates (reboot at 04:30 if needed)
#   2. makes your own user with sudo, and copies root's SSH key to it
#   3. SSH: no root login, no passwords (key only), at most 3 tries
#   4. firewall: only SSH, 80 and 443 come in; fail2ban blocks addresses that keep guessing
#   5. 2 GB of swap, so the server slows down instead of crashing when memory is short
#   6. installs Docker (with log size limits) and the folder /opt/krushisetu
#
# BEFORE you close the root window afterwards, open a NEW window and check you can log in:
#   ssh <your-user-name>@<server-ip>

set -Eeuo pipefail
trap 'echo "ERROR on line $LINENO. Nothing after it was done; fix it and run the script again." >&2' ERR

user=${1:-}
[ "$(id -u)" = 0 ] || { echo "Run it as root." >&2; exit 1; }
[[ $user =~ ^[a-z][a-z0-9_-]{1,31}$ ]] || { echo "Give a user name (small letters), for example: bash setup-server.sh pranav" >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "This script is for Ubuntu (this is $PRETTY_NAME)." >&2; exit 1; }
step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

step "1. Updating the system"
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confold upgrade
apt-get -y -q install ca-certificates curl git ufw fail2ban unattended-upgrades
timedatectl set-timezone Asia/Kolkata
cat > /etc/apt/apt.conf.d/52krushisetu-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF

step "2. Your user: $user"
id "$user" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$user"
usermod -aG sudo "$user"
home=$(getent passwd "$user" | cut -d: -f6)
install -d -m 700 -o "$user" -g "$user" "$home/.ssh"
if [ -s /root/.ssh/authorized_keys ]; then
  touch "$home/.ssh/authorized_keys"
  # Adds root's keys that the user doesn't have yet.
  missing=$(grep -vxF -f "$home/.ssh/authorized_keys" /root/.ssh/authorized_keys || true)
  [ -z "$missing" ] || printf '%s\n' "$missing" >> "$home/.ssh/authorized_keys"
fi
[ -f "$home/.ssh/authorized_keys" ] && chown "$user:$user" "$home/.ssh/authorized_keys" && chmod 600 "$home/.ssh/authorized_keys"
# sudo asks for this password; without one, sudo can't be used.
if passwd -S "$user" | awk '{exit !($2 == "L" || $2 == "NP")}'; then
  echo "Choose a password for $user (sudo asks for it):"
  passwd "$user"
fi

step "3. SSH"
if ! grep -qE '^(ssh-|ecdsa-|sk-)' "$home/.ssh/authorized_keys" 2>/dev/null; then
  echo "SKIPPED: $user has no SSH key yet, so turning off passwords would lock you out." >&2
  echo "Add your key to $home/.ssh/authorized_keys and run this script again." >&2
else
  # "00-" so it is read before 50-cloud-init.conf: for each setting, SSH uses the first value it reads.
  cat > /etc/ssh/sshd_config.d/00-krushisetu.conf <<EOF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowUsers $user
EOF
  sshd -t
  systemctl reload ssh
  echo "Done. Keep this window open and test a new login now: ssh $user@<server-ip>"
fi

step "4. Firewall and fail2ban"
ufw default deny incoming
ufw default allow outgoing
ufw limit OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# Note: ports that Docker publishes skip ufw. Only 80 and 443 are published (docker-compose.prod.yml).
cat > /etc/fail2ban/jail.d/krushisetu.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

step "5. Swap"
if [ -z "$(swapon --show=NAME --noheadings)" ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/99-krushisetu.conf
sysctl -q --system

step "6. Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "5" },
  "live-restore": true
}
EOF
systemctl restart docker
usermod -aG docker "$user"
install -d -o "$user" -g "$user" -m 750 /opt/krushisetu

step "All done"
cat <<EOF
Next (docs/Server-Guide.md, part 3):
  1. In a NEW window:  ssh $user@<server-ip>     (root login is now off)
  2. Clone the code into /opt/krushisetu, fill in .env and backup.env, run deploy/deploy.sh
EOF
