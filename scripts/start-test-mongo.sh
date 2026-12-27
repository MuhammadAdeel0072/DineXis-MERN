#!/usr/bin/env bash
# Starts an empty, throwaway MongoDB in Docker for the tests, on this computer
# only. Used by CI. Remove it with: docker rm -f dinexis-test-mongo
set -euo pipefail
name=dinexis-test-mongo
# Transactions need a replica set. The tests also wait for expired sign-in
# codes to be deleted, which MongoDB otherwise checks only once a minute.
docker run -d --name "$name" -p 127.0.0.1:27117:27017 mongo:8.0 \
  --replSet rs0 --bind_ip_all --setParameter ttlMonitorSleepSecs=1 > /dev/null
ask() { docker exec "$name" mongosh --quiet --eval "$1"; }
for _ in $(seq 1 60); do
  if ask 'try { rs.status().ok } catch { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] }).ok }' > /dev/null 2>&1 \
    && [ "$(ask 'db.hello().isWritablePrimary' 2> /dev/null)" = true ]; then
    echo "TEST_MONGO_URI=mongodb://127.0.0.1:27117"
    exit 0
  fi
  sleep 1
done
docker logs --tail 40 "$name"
echo "MongoDB did not become ready" >&2
exit 1
