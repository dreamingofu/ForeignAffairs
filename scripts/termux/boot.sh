#!/data/data/com.termux/files/usr/bin/sh
# Optional: copy to ~/.termux/boot/meridian to start Meridian with the phone (needs the Termux:Boot app).
termux-wake-lock
scripts=$HOME/meridian/current/scripts/termux
exec sh "$scripts/node.sh" "$scripts/meridian.js" start
