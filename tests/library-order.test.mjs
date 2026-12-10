import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LibraryOrder} from '../lib/library-order.mjs';

test('library order can move a song and persist every current track',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE tracks(id TEXT,user_id TEXT,artist TEXT,created INTEGER)');
 const put=db.prepare('INSERT INTO tracks VALUES(?,?,?,?)');
 put.run('a','u','Artist',100);put.run('b','u','Artist',200);put.run('c','u','Artist',300);
 const order=new LibraryOrder(db);
 assert.deepEqual(order.ordered('u'),['c','b','a']);
 assert.deepEqual(order.move('u','a','b',true),['c','b','a']);
 assert.deepEqual(order.move('u','c','a',false),['b','c','a']);
 assert.deepEqual(order.list('u'),['b','c','a']);
 assert.deepEqual(order.ordered('u'),['b','c','a']);
 db.close();
});
