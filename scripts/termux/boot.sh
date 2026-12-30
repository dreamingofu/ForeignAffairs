#!/data/data/com.termux/files/usr/bin/sh
# Optional: copy to ~/.termux/boot/meridian to start Meridian with the phone (needs the Termux:Boot app).
termux-wake-lock
exec node "$HOME/meridian/current/scripts/termux/meridian.js" start
