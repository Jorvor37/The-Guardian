import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { framework } from '../workflow/engine.mjs';

test('review requires the current commit and merges only after approval', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'guardian-review-'));
  const db = new DatabaseSync(':memory:');
  try {
    const router = framework({root: dataDir, dataDir, db, json: (_, status, body) => ({status,body}), readBody: async req => req.body});
    const folder = join(dataDir, 'framework', 'test');
    const repo = join(folder, 'repo');
    mkdirSync(repo, {recursive:true});
    const git = (...args) => execFileSync('git', args, {cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
    git('init','-b','main'); git('config','user.name','Test'); git('config','user.email','test@localhost');
    git('commit','--allow-empty','-m','baseline');
    const base = git('rev-parse','main');
    git('init','--bare',join(folder,'review.git'));
    git('remote','add','review',join(folder,'review.git'));
    git('switch','-c','repair');
    writeFileSync(join(repo,'example.txt'),'fixture');
    git('add','.'); git('commit','-m','fixture change');
    const commit = git('rev-parse','repair');
    const run = {id:'test',created:'2026-01-01',stage:'Review',events:[],attempts:[{}],limit:1,feedback:[],commit};
    const seed = () => db.prepare('INSERT OR REPLACE INTO framework_runs VALUES (?,?)').run(run.id,JSON.stringify(run));
    const post = (action,body) => router({method:'POST',body},{},'/api/framework/'+action);
    seed();
    assert.equal((await post('approve',{id:'test',commit:base})).status,409);
    assert.equal((await post('changes',{id:'test',commit,feedback:' '})).status,400);
    assert.equal(git('rev-parse','main'),base);
    assert.equal((await post('approve',{id:'test',commit})).body.stage,'Merged');
    assert.equal(git('rev-parse','main'),commit);
    assert.equal(git('rev-parse','review/main'),commit);
    assert.equal((await post('approve',{id:'test',commit})).status,409);
  } finally { db.close(); rmSync(dataDir,{recursive:true,force:true}); }
});
