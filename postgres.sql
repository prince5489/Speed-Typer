CREATE TABLE IF NOT EXISTS users(
 id SERIAL PRIMARY KEY,
 username TEXT NOT NULL UNIQUE,
 "friendId" TEXT NOT NULL UNIQUE,
 salt TEXT NOT NULL,
 digest TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
 hash TEXT PRIMARY KEY,
 "user" INTEGER NOT NULL REFERENCES users,
 expires BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS friendships(
 lo INTEGER NOT NULL REFERENCES users,
 hi INTEGER NOT NULL REFERENCES users,
 sender INTEGER NOT NULL REFERENCES users,
 accepted INTEGER NOT NULL DEFAULT 0,
 created BIGINT NOT NULL,
 PRIMARY KEY(lo,hi),
 CHECK(lo<hi AND sender IN (lo,hi) AND accepted IN (0,1))
);
CREATE TABLE IF NOT EXISTS challenges(
 id TEXT PRIMARY KEY,
 "user" INTEGER NOT NULL REFERENCES users,
 difficulty TEXT NOT NULL,
 duration INTEGER NOT NULL,
 passage TEXT NOT NULL,
 created BIGINT NOT NULL,
 started BIGINT
);
CREATE INDEX IF NOT EXISTS active ON challenges("user",started);
CREATE TABLE IF NOT EXISTS results(
 id SERIAL PRIMARY KEY,
 challenge TEXT NOT NULL UNIQUE,
 "user" INTEGER NOT NULL REFERENCES users,
 difficulty TEXT NOT NULL CHECK(difficulty IN ('Easy','Medium','Hard')),
 duration INTEGER NOT NULL CHECK(duration IN (15,30,60,120)),
 wpm INTEGER NOT NULL CHECK(wpm BETWEEN 0 AND 300),
 accuracy INTEGER NOT NULL CHECK(accuracy BETWEEN 0 AND 100),
 mistakes INTEGER NOT NULL,
 date BIGINT NOT NULL,
 timeline TEXT NOT NULL,
 record INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS scores ON results("user",difficulty,duration,wpm DESC,accuracy DESC,date);
CREATE TABLE IF NOT EXISTS notifications(
 id SERIAL PRIMARY KEY,
 recipient INTEGER NOT NULL REFERENCES users,
 actor INTEGER NOT NULL REFERENCES users,
 event TEXT NOT NULL,
 message TEXT NOT NULL,
 date BIGINT NOT NULL,
 seen INTEGER NOT NULL DEFAULT 0,
 UNIQUE(recipient,event)
);
CREATE UNIQUE INDEX IF NOT EXISTS username_ci ON users(lower(username));

-- A single owner, provisioned outside public registration.
CREATE TABLE IF NOT EXISTS dashboard_owner(
 slot INTEGER PRIMARY KEY CHECK(slot=1),
 owner_id INTEGER UNIQUE REFERENCES users(id),
 setup_hash TEXT,
 expires BIGINT,
 CHECK((owner_id IS NULL AND setup_hash IS NOT NULL AND expires IS NOT NULL)
    OR (owner_id IS NOT NULL AND setup_hash IS NULL AND expires IS NULL))
);

ALTER TABLE results ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en' CHECK(language IN ('en','hi'));
