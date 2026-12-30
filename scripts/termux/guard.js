// Loaded into the server by the supervisor. Android can kill the supervisor alone, and an orphan would keep the port.
process.once('disconnect', () => process.kill(process.pid, 'SIGTERM'));
process.channel?.unref(); // The channel must not keep a server alive that has shut down.
