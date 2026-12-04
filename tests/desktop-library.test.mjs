import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {desktopLibrary} from '../lib/desktop-library.mjs';

const hash=token=>createHash('sha256').update(token).digest('hex');
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,password TEXT,name TEXT,guest INT,created INT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,label TEXT,created INT,seen INT,expires INT); CREATE TABLE tracks(id TEXT PRIMARY KEY,user_id TEXT);');
 db.exec("INSERT INTO users VALUES('guest',NULL,NULL,'visitor',1,1),('registered','qa@example.invalid','not-used','qa',0,1); INSERT INTO tracks VALUES('local-song','guest');");
 return db;
}

test('desktop account survives lost and expired cookies and revocation is respected',()=>{
 const db=fixture();
 try{
  const from=desktopLibrary(db).restore();
  assert.equal(from.guest,true);
  assert.equal(db.prepare('SELECT user_id FROM sessions WHERE id=?').get(hash(from.token)).user_id,'guest');
  db.prepare('UPDATE sessions SET expires=1 WHERE id=?').run(hash(from.token));
  const reopened=desktopLibrary(db).restore(from.token);
  assert.notEqual(reopened.token,from.token);
  assert.equal(db.prepare('SELECT user_id FROM sessions WHERE id=?').get(hash(reopened.token)).user_id,'guest');
  assert.equal(db.prepare('SELECT expires FROM sessions WHERE id=?').get(hash(reopened.token)).expires,Number.MAX_SAFE_INTEGER);

  const signIn='b'.repeat(64);
  db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(hash(signIn),'registered','Windows 电脑',0,0,Date.now()+86400000);
  assert.equal(desktopLibrary(db).remember(signIn),true);
  assert.equal(desktopLibrary(db).restore().guest,false);
  const id=db.prepare('SELECT session_id FROM desktop_library').get().session_id;
  desktopLibrary(db).forget(id);
  db.prepare('DELETE FROM sessions WHERE id=?').run(id);
  assert.equal(desktopLibrary(db).restore().guest,true);
 }finally{db.close();}
});
