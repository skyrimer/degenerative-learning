import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topics, classifyTitle, createCustomInterest, parseCustomInterests, videoInterestIds } from '../public/interests.js';
import { videos } from '../public/catalog.js';

test('related interests recognize retrieval, memory, alignment, scaling, and foundations',()=>{
  const examples={retrieval:'RAG and embedding rerankers',alignment:'Training reward models with human feedback',trainingdata:'Synthetic data curation',memory:'Context engineering and agent memory',multiagent:'Cooperative multi-agent systems',interpretability:'Mechanistic interpretability with sparse autoencoders',distributed:'Tensor parallel distributed training',compression:'Low-precision quantization',finetuning:'QLoRA fine-tuning',reasoning:'Test-time compute and reasoning',deployment:'Model serving and monitoring',statistics:'Confidence intervals and experimental design',linearalgebra:'Scaling optimizers with momentum and weight decay',probability:'Bayesian probability and information theory'};
  for(const [id,title]of Object.entries(examples))assert.ok(classifyTitle(title).includes(id),`Add a matching rule for ${id}: ${title}`);
  assert.equal(new Set(topics.map(topic=>topic.id)).size,topics.length);
  for(const topic of topics)assert.ok(topic.pattern instanceof RegExp,`Add a matching rule for ${topic.id}`);
});

test('custom terms match complete words and phrases, with punctuation normalized',()=>{
  const result=createCustomInterest('Kernel caching','KV-cache, RL',topics);
  assert.equal(result.ok,true);
  const interest=result.interest;
  assert.ok(videoInterestIds({title:'Optimizing the KV cache',kind:'discovery',topics:[]},[interest]).includes(interest.id));
  assert.ok(videoInterestIds({title:'An RL training environment',kind:'discovery',topics:[]},[interest]).includes(interest.id));
  assert.ok(!videoInterestIds({title:'World models',kind:'discovery',topics:[]},[interest]).includes(interest.id));
  assert.deepEqual(videoInterestIds({title:'KV cache giveaway',kind:'discovery',topics:[]},[interest]),[]);
});

test('custom interests match selected video notes without matching generic upload notes',()=>{
  const result=createCustomInterest('Benchmark leakage','benchmark leakage',topics);
  assert.equal(result.ok,true);
  const selected=videos.find(video=>video.id==='wcUJWP6WpGM');
  assert.ok(videoInterestIds(selected,[result.interest]).includes(result.interest.id));
  assert.ok(!videoInterestIds({title:'Campus tour',kind:'discovery',topics:[],why:'benchmark leakage'},[result.interest]).includes(result.interest.id));
  assert.ok(videoInterestIds(videos.find(video=>video.id==='YdeuQhlHmCA')).includes('retrieval'));
});

test('browser-storage round trips preserve custom IDs and all twelve aliases',()=>{
  const result=createCustomInterest('Compiler details',Array.from({length:12},(_,index)=>`compiler term ${index}`).join(','),topics);
  assert.equal(result.ok,true);
  const restored=parseCustomInterests(JSON.parse(JSON.stringify([result.interest])));
  assert.deepEqual(restored,[result.interest]);
  assert.deepEqual(parseCustomInterests([{...result.interest,id:'invalid-id'}]),[]);
});

test('invalid and duplicate custom interests produce actionable validation errors',()=>{
  assert.equal(createCustomInterest('','',topics).ok,false);
  assert.equal(createCustomInterest('  reinforcement LEARNING ','',topics).ok,false);
  assert.equal(createCustomInterest('Compiler details','.*',topics).ok,false);
  const first=createCustomInterest('Compiler details','tensor compiler',topics);
  assert.equal(first.ok,true);
  assert.equal(createCustomInterest('compiler details','', [...topics,first.interest]).ok,false);
});
