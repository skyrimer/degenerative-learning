import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, loadFeeds } from '../src/feed.js';
import { classifyTitle, createCustomInterest, videoInterestIds } from '../public/interests.js';
import { videos, paths, channels } from '../public/catalog.js';

const entry=(id,title)=>`<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>2026-11-28T12:00:00+00:00</published></entry>`;
test('trusted feeds retain custom-topic candidates while default display stays in scope',()=>{
  const xml=`<feed xmlns:yt="youtube">${entry('kCc8FmEb1nY','Build a language model &amp; tokenizer')}${entry('aircAruvnKk','Campus tour and graduation')}${entry('eMlx5fFNoYc','Agent harness giveaway')}${entry('aaaaaaaaaaa','Building a tensor compiler')}${entry('not-a-video-id','GPU inference')}${entry('bbbbbbbbbbb','')}</feed>`;
  const parsed=parseFeed(xml,channels[0]);
  assert.equal(parsed.length,4);
  assert.deepEqual(parsed.filter(video=>videoInterestIds(video).length).map(video=>video.id),['kCc8FmEb1nY']);
  assert.equal(parsed[0].title,'Build a language model & tokenizer');
  assert.equal(parsed[0].kind,'discovery');
  const custom=createCustomInterest('Compiler internals','tensor compiler',[]);
  assert.equal(custom.ok,true);
  assert.deepEqual(parsed.filter(video=>videoInterestIds(video,[custom.interest]).includes(custom.interest.id)).map(video=>video.id),['aaaaaaaaaaa']);
});
test('academic and systems topics remain in scope',()=>{
  assert.ok(classifyTitle('Bayes theorem and probability').includes('mathematics'));
  for(const title of ['Mathematics for AI','Linear algebra: eigenvectors','Statistics for machine learning','Multivariable calculus','Singular value decomposition'])assert.ok(classifyTitle(title).includes('mathematics'),title);
  assert.ok(classifyTitle('Terminal-Bench: Evaluating AI Agents').includes('evals'));
  assert.ok(classifyTitle('LLM-as-a-Judge: How to Grade AI Agents').includes('evals'));
  assert.ok(classifyTitle('Your LLM Judge Is Hallucinating Too').includes('evals'));
  assert.ok(classifyTitle('Inference: KV cache and Triton kernels').includes('inference'));
  assert.equal(classifyTitle('Introducing our new company office').length,0);
  assert.equal(classifyTitle('What is the Riemann Hypothesis?').length,0);
});
test('discovery recognizes post-training, distillation, RL, and software factories',()=>{
  for(const title of ['Post-training language models','Self-distillation from production traces','DPO for preference optimization','GRPO and verifiable rewards'])assert.ok(classifyTitle(title).includes('posttraining'),title);
  for(const title of ['Reinforcement Learning from Human Feedback','Engineering RL Environments','Policy gradients for agents'])assert.ok(classifyTitle(title).includes('rl'),title);
  for(const title of ['Knowledge Distillation: How LLMs train each other','On-policy self-distillation'])assert.ok(classifyTitle(title).includes('distillation'),title);
  assert.ok(!classifyTitle('Supervised fine-tuning').includes('distillation'));
  for(const title of ['The Software Factory','Engineer Your Coding Agents Like Any Other System','SWE-rebench: Lessons from Evaluating Coding Agents'])assert.ok(classifyTitle(title).includes('software'),title);
  assert.ok(channels.some(channel=>channel.name==='AI Engineer'&&channel.id==='UCLKPca3kwwd-B59HNr-_lvA'));
});
test('invalid upstream responses remain failures, while valid empty feeds remain empty',async()=>{
  assert.throws(()=>parseFeed('<html>Access denied</html>',channels[0]),/Invalid channel feed/);
  assert.deepEqual(parseFeed('<feed></feed>',channels[0]),[]);
  const result=await loadFeeds(async()=>new Response('unavailable',{status:503}));
  assert.equal(result.channelsChecked,0);assert.equal(result.failures.length,channels.length);assert.deepEqual(result.videos,[]);
});
test('partial channel failure preserves successful uploads and identifies missing channels',async()=>{
  const result=await loadFeeds(async url=>url.includes(channels[0].id)?new Response(`<feed>${entry('eMlx5fFNoYc','Attention in transformers')}</feed>`):new Response('blocked',{status:403}),Date.parse('2026-11-29T12:00:00Z'));
  assert.equal(result.channelsChecked,1);assert.equal(result.videos.length,1);assert.equal(result.failures.length,channels.length-1);
});
test('discovery excludes feed entries older than two years',async()=>{
  const result=await loadFeeds(async()=>new Response(`<feed>${entry('eMlx5fFNoYc','Attention in transformers')}</feed>`),Date.parse('2029-11-29T12:00:00Z'));
  assert.equal(result.channelsChecked,channels.length);assert.deepEqual(result.videos,[]);
});
test('two-year discovery includes the boundary and older uploads, but excludes future dates',async()=>{
  const dated=(id,published)=>`<entry><yt:videoId>${id}</yt:videoId><title>Language models</title><published>${published}</published></entry>`;
  const xml=`<feed>${dated('aaaaaaaaaaa','2024-11-29T12:00:00Z')}${dated('bbbbbbbbbbb','2025-05-29T12:00:00Z')}${dated('ccccccccccc','2024-11-29T11:59:59Z')}${dated('ddddddddddd','2026-11-29T12:00:01Z')}</feed>`;
  const result=await loadFeeds(async url=>new Response(url.includes(channels[0].id)?xml:'<feed></feed>'),Date.parse('2026-11-29T12:00:00Z'));
  assert.deepEqual(result.videos.map(video=>video.id),['bbbbbbbbbbb','aaaaaaaaaaa']);
});
test('the calendar two-year window handles February 29',async()=>{
  const xml='<feed><entry><yt:videoId>aaaaaaaaaaa</yt:videoId><title>Language models</title><published>2026-02-28T12:00:00Z</published></entry></feed>';
  const result=await loadFeeds(async url=>new Response(url.includes(channels[0].id)?xml:'<feed></feed>'),Date.parse('2028-02-29T12:00:00Z'));
  assert.equal(result.videos.length,1);
});
test('catalog IDs are unique, valid, and all learning-path entries resolve',()=>{
  const ids=new Set(videos.map(video=>video.id));assert.equal(ids.size,videos.length);
  videos.forEach(video=>assert.match(video.id,/^[A-Za-z0-9_-]{11}$/));
  assert.equal(new Set(channels.map(channel=>channel.id)).size,channels.length);
  channels.forEach(channel=>assert.match(channel.id,/^UC[A-Za-z0-9_-]{22}$/));
  paths.forEach(path=>path.ids.forEach(id=>assert.ok(ids.has(id),`Missing video ${id}`)));
});
