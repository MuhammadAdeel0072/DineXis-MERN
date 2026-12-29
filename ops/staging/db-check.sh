#!/bin/bash
# Is the database ready? The first time, it also starts the replica set (needed
# for transactions) and makes one user for the app and one for the backups.
ask() { mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "$1"; }
[ "$(ask 'db.hello().isWritablePrimary')" = true ] || { ask 'try { rs.status() } catch (e) { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "db:27017" }] }) }' > /dev/null; exit 1; }
ask '
  const make = (where, user, pwd, roles) => { const d = db.getSiblingDB(where); if (!d.getUser(user)) d.createUser({ user, pwd, roles }); };
  make("dinexis", "dinexis", process.env.DB_PASSWORD, [{ role: "readWrite", db: "dinexis" }]);
  make("admin", "backup", process.env.DB_BACKUP_PASSWORD, [{ role: "backup", db: "admin" }]);
' > /dev/null
