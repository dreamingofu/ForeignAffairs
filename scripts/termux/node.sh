#!/data/data/com.termux/files/usr/bin/sh
# Runs node with Meridian's own copy of OpenSSL when there is one, so that the packages of other programs stay as they are.
lib=$HOME/meridian/runtime/data/data/com.termux/files/usr/lib
if [ -e "$lib/libcrypto.so.4" ]; then export LD_LIBRARY_PATH="$lib"; fi
exec node "$@"
