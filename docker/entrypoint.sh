#!/bin/sh
set -e

# Run any pending migrations before serving. With no arguments the container serves the app;
# pass a command (e.g. `queue:work`) to run that instead, such as for a separate worker service.
if [ "$#" -eq 0 ]; then
    if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
        /app/today-app migrate --force
    fi
    exec /app/today-app
fi

exec /app/today-app "$@"
