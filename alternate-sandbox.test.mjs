// Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { readFileSync } from 'node:fs';
import { startBackend } from './desktop-backend.mjs';
import { IsolatedInstaller, metadataForModsDirectory } from './filesystem.mjs';
import * as filesystemModule from './filesystem.mjs';
import { SettingsStore } from './settings-store.mjs';
import { translate } from './localization.mjs';

function fixture(options = {}) {
  const originalTmpdir=os.tmpdir;
  const fixtureVolume=path.parse(process.cwd()).root;
  const otherVolume=fixtureVolume.toLowerCase()==='x:\\'?'Y:\\':'X:\\';
  const primaryMods=path.join(options.crossVolumeDescendant?otherVolume:fixtureVolume,'SyntheticCS1Mods');
  const syntheticTmpdir=options.tempInsideMetadata?path.join(metadataForModsDirectory(primaryMods),'backups'):path.join(fixtureVolume,'SyntheticCS1Temp');
  os.tmpdir=()=>syntheticTmpdir;
  const temp = path.resolve(os.tmpdir());
  const old = path.join(temp, 'cs1-dev-manager-test-Old123');
  const oldCaseVariant=path.join(temp,'cs1-dev-manager-test-old123');
  const fresh = path.join(temp, 'cs1-dev-manager-test-New456');
  // Retained v3 fixture: const mods = path.join(temp, 'synthetic-existing-mods');
  const mods = primaryMods;
  const modsAlt=path.join(path.parse(temp).root,'syntheticcs1mods');
  const modsThird=path.join(path.parse(temp).root,'SyntheticThirdMods');
  const invalidCreated=path.join(temp,'SyntheticUnexpectedDirectory');
  const outsideCreated=path.join(path.parse(temp).root,'SyntheticOutside','cs1-dev-manager-test-Out123');
  const alternate = path.join(temp, 'cs1-dev-manager-test-Other789');
  let saved = { schema:1, mode:options.mode ?? 'sandbox', sandbox:old, modsRoot:mods,
    preferences:{language:'en',theme:'system'}, custom:{keep:true} };
  if(options.noSandbox)saved.sandbox=null;
  if(options.noMods)saved.modsRoot=null;
  if(options.savedSandbox==='temp')saved.sandbox=temp;
  if(options.savedSandbox==='ancestor')saved.sandbox=path.dirname(temp);
  if(options.modsOverlap==='same')saved.modsRoot=temp;
  if(options.modsOverlap==='ancestor')saved.modsRoot=path.dirname(temp);
  if(options.modsOverlap==='descendant')saved.modsRoot=path.join(temp,'SyntheticNestedMods');
  if(options.defaultsOnly)saved={schema:1,mode:'unconfigured',sandbox:null,modsRoot:null};
  if(options.language&&saved.preferences)saved.preferences.language=options.language;
  const original=structuredClone(saved);
  const input=new PassThrough(), output=new PassThrough(), pending=new Map();
  const originalOutputEnd=output.end.bind(output);
  output.end=(...args)=>{os.tmpdir=originalTmpdir;return originalOutputEnd(...args);};
  let text='',nextId=1, oldRoot=21n, freshRoot=41n, tempChecks=0, initialized=false;
  let newProbeCount=0;let settingsPresent=true;
  let oldMeta=31n;
  let modsInode=61n;
  let modsAltInode=options.modsAlternateSameAsFirst?61n:71n;
  let modsAltUnknown=!!options.modsAlternateUnknown,modsAltChecks=0;
  let startupModsCalls=0;
  let guardEmptyRootPending=false;
  const calls={create:0,constructor:0,oldProbe:0,settings:0,events:[],constructorOptions:null};
  const snapshot=(root,meta)=>({rootIdentity:{dev:1n,ino:root},metaIdentity:{dev:1n,ino:meta},audit:()=>({installed:null})});
  output.on('data',bytes=>{text+=bytes.toString('utf8');let end;while((end=text.indexOf('\n'))>=0){
    const line=text.slice(0,end);text=text.slice(end+1);if(!line)continue;const reply=JSON.parse(line), item=pending.get(reply.id);
    if(item){pending.delete(reply.id);clearTimeout(item.timer);item.resolve(reply);}
  }});
  const command=value=>new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>reject(new Error('SYNTHETIC_REPLY_TIMEOUT')),3000);
    pending.set(id,{resolve,reject,timer});input.write(JSON.stringify({...value,id})+'\n');});
  class FakeInstaller {
    constructor(location, config) {
      calls.constructor++;calls.constructorOptions=config;calls.events.push('initialize');
      assert.equal(location,fresh);
      if(options.rootChangedAtInitialize)freshRoot=42n;
      if(config?.expectedPresence==='absent'&&options.metadataExists)throw new Error('METADATA_PRESENCE_CHANGED');
      if(config?.expectedRoot&&(config.expectedRoot.dev!==1n||config.expectedRoot.ino!==freshRoot))throw new Error('DESTINATION_IDENTITY_CHANGED');
      if(options.initializeFailure)throw new Error('SYNTHETIC_INITIALIZE_FAILURE');
      initialized=true;Object.assign(this,snapshot(freshRoot,51n));
    }
    static inspectSandbox(location) {
      if(location===old&&options.oldMetaDynamic){calls.oldProbe++;if(options.oldStatus!=='valid')throw new Error('SYNTHETIC_OLD_UNVERIFIABLE');return snapshot(oldRoot,oldMeta);}
      if(location===old){calls.oldProbe++;if(options.oldStatus!=='valid')throw new Error('SYNTHETIC_OLD_UNVERIFIABLE');return snapshot(oldRoot,31n);}
      if(location===fresh){if(!initialized)throw new Error('SYNTHETIC_NEW_UNINITIALIZED');
        newProbeCount++;if(options.newChangedAtFinalProbe&&newProbeCount>=2)freshRoot=43n;
        if(options.newInspectFailure)throw new Error('SYNTHETIC_NEW_UNSAFE');return snapshot(options.newChangedAfterInitialize?43n:freshRoot,51n);}
      throw new Error('UNEXPECTED_SANDBOX');
    }
    static inspectModsRoot(location) {
      if(!options.modsCaseSensitive&&process.platform==='win32'&&path.resolve(location).toLowerCase()===path.resolve(mods).toLowerCase())location=mods;
      if(location===temp){tempChecks++;if(options.tempLink)throw new Error('SYNTHETIC_LINK');
        if(options.tempUnknown)return {dev:0n,ino:0n};return {dev:1n,ino:options.tempChangedAfterCreate&&calls.create?12n:11n};}
      if(location===fresh){if(options.freshLink)throw new Error('SYNTHETIC_LINK');
        if(options.freshUnknown)return {dev:0n,ino:0n};return {dev:1n,ino:options.aliasKnownRoot?oldRoot:freshRoot};}
      if(location===old){if(options.oldStatus==='link')throw new Error('SYNTHETIC_LINK');
        if(options.oldStatus==='unknown')return {dev:0n,ino:0n};
        if(options.oldRootMissing)throw Object.assign(new Error('SYNTHETIC_MISSING'),{code:'ENOENT'});
        return {dev:1n,ino:options.oldAliasParent?11n:oldRoot};}
      if(location===modsAlt&&options.modsCaseSensitive){modsAltChecks++;if(options.modsAltChangesOnPost&&modsAltChecks>=3)modsAltInode=71n;
        return {dev:1n,ino:modsAltUnknown?0n:modsAltInode};}
      if(location===modsThird)return {dev:1n,ino:81n};
      if([metadataForModsDirectory(mods),metadataForModsDirectory(modsAlt),metadataForModsDirectory(modsThird)].includes(location)){
        if(options.metadataMissing&&!(options.metadataAppearsAfterCreate&&calls.create))throw Object.assign(new Error('SYNTHETIC_MISSING'),{code:'ENOENT'});
        return {dev:1n,ino:91n};
      }
      if(location===mods&&options.modsLink)throw new Error('SYNTHETIC_LINK');
      if(location===mods&&guardEmptyRootPending){guardEmptyRootPending=false;return {dev:1n,ino:71n};}
      if(location===mods&&options.modsMissing)throw Object.assign(new Error('SYNTHETIC_MISSING'),{code:'ENOENT'});
      if(location===mods&&options.modsAliasTemp)return {dev:1n,ino:11n};
      if(location===mods&&options.modsUnknown)return {dev:0n,ino:0n};
      if(location===mods&&options.modsDynamic)return {dev:1n,ino:modsInode};
      if(location===mods)return {dev:1n,ino:modsInode};
      throw new Error('UNEXPECTED_ROOT');
    }
    static inspectModsMetadataIdentity(location) {if(options.modsOverlap==='same'&&location===temp)return snapshot(11n,31n);if(location===modsThird)return snapshot(81n,31n);if(location===modsAlt&&options.modsCaseSensitive)return snapshot(options.modsAltMetadataOther?72n:modsAltInode,31n);assert.equal(location,mods);return snapshot(modsInode,31n);}
    static forModsDirectory(location) {if(options.modsOverlap==='same'&&location===temp)return snapshot(11n,31n);if(location===modsThird)return snapshot(81n,31n);if(location===modsAlt&&options.modsCaseSensitive)return snapshot(modsAltInode,31n);assert.equal(location,mods);startupModsCalls++;
      if(options.startupIntermediate&&startupModsCalls===1)IsolatedInstaller.inspectModsRoot(location);
      if(options.guardedABA&&startupModsCalls===2){if(options.guardedEmpty){guardEmptyRootPending=true;return null;}return snapshot(71n,31n);}
      return snapshot(options.startupABA&&startupModsCalls===1?71n:modsInode,31n);}
    static inspectVolumeRoot(location) {
      if(options.crossVolumeDescendant&&location===path.parse(mods).root&&location!==path.parse(temp).root)
        return {dev:1n,ino:1n,isDirectory:()=>true,isSymbolicLink:()=>false};
      assert.equal(location,path.parse(temp).root);
      if(options.volumeRootLink)throw new Error('SYNTHETIC_LINK');
      return {dev:1n,ino:options.volumeRootUnknown?0n:options.crossVolumeDescendant?91n:options.volumeRootAliasesMods?modsInode:options.volumeRootAliasesAlternate?modsAltInode:
        options.volumeRootChangedAfterCreate&&calls.create?2n:1n,isDirectory:()=>true,isSymbolicLink:()=>false};
    }
  }
  const settings={load:()=>structuredClone(saved),lastLoadResult:{},update(transform){
    if(options.settingsDisappeared){calls.settings++;settingsPresent=false;
      if(arguments[1]?.requireExisting===true)throw new Error('LOCAL_STATE_CHANGED');
      const next=transform({schema:1,mode:'unconfigured',sandbox:null,modsRoot:null});saved=structuredClone(next);settingsPresent=true;return {state:structuredClone(saved)};}
    calls.settings++;const next=transform(structuredClone(saved));
    if(options.externalChangeAfterTransform){saved={...saved,sandbox:alternate};throw new Error('LOCAL_STATE_CHANGED');}
    if(options.saveFailure)throw new Error('LOCAL_STATE_RECOVERY_REQUIRED');
    saved=structuredClone(next);calls.events.push('saved');
    return {state:structuredClone(saved),...(options.committedWarning?{warning:'LOCAL_STATE_COMMITTED_REVIEW',lockMayRemain:true}:{})};
  }};
  const serviceFactory=()=>({provider:null,sources:new Map(),rows:()=>[],refresh:async()=>{throw new Error('UNEXPECTED_NETWORK');},execute:async()=>{throw new Error('UNEXPECTED_OPERATION');}});
  const createSandbox=()=>{calls.create++;calls.events.push('create');if(options.targetChangedAfterCreate)oldRoot=22n;
    if(options.targetMetaChangedAfterCreate)oldMeta=32n;
    if(options.modsChangedAfterCreate)modsInode=62n;
    if(options.createFailure)throw new Error('SYNTHETIC_CREATE_FAILURE');return options.sameOldPath?old:options.createCaseVariant?oldCaseVariant:options.createInvalidName?invalidCreated:options.createOutside?outsideCreated:fresh;};
  return {temp,old,oldCaseVariant,fresh,mods,modsAlt,modsThird,invalidCreated,outsideCreated,alternate,original,calls,input,output,settings,Installer:FakeInstaller,serviceFactory,createSandbox,command,
    saved:()=>structuredClone(saved),changeOld:()=>{oldRoot=22n;},externalChange:()=>{saved={...saved,sandbox:alternate};},
    changePreferences:()=>{saved.preferences={...saved.preferences,theme:'dark'};},settingsPresent:()=>settingsPresent,
    changeMeta:()=>{oldMeta=32n;},changeAlt:()=>{modsAltInode=71n;},resolveAlt:()=>{modsAltUnknown=false;},restoreGuard:()=>{guardEmptyRootPending=false;},
    close:()=>{input.end();output.end();}};
}
async function start(f){await startBackend({settings:f.settings,input:f.input,output:f.output,Installer:f.Installer,serviceFactory:f.serviceFactory,createSandbox:f.createSandbox});}
const choose={command:'destination',mode:'sandbox',confirmed:true,createNewSandbox:true};

test('alternate sandbox: startup ABA observation remains uncertain after switching destination',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',startupABA:true,volumeRootAliasesAlternate:true});try{
    await start(f);const third=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsThird});assert.equal(third.ok,true,third.error);
    const saved=f.saved();const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);
  }finally{f.close();}
});

test('alternate sandbox: scoped filesystem observation captures intermediate identities and restores scope',t=>{
  assert.equal(typeof filesystemModule.withDirectoryIdentityObserver,'function');
  const root=path.parse(process.cwd()).root,mods=path.join(root,'SyntheticObserverMods');let probes=0;
  const stat=ino=>({dev:1n,ino,isDirectory:()=>true,isSymbolicLink:()=>false});
  t.mock.method(fs,'lstatSync',name=>{if(path.resolve(name)===path.resolve(root))return stat(1n);
    assert.equal(path.resolve(name),path.resolve(mods));return stat(++probes===1?71n:61n);});
  const observations=[];filesystemModule.withDirectoryIdentityObserver((name,value)=>observations.push([path.resolve(name),value?.ino??null]),()=>IsolatedInstaller.inspectModsRoot(mods));
  assert.deepEqual(observations.filter(([name])=>name===path.resolve(mods)).map(([,ino])=>ino),[71n,61n]);
  const count=observations.length;IsolatedInstaller.inspectModsRoot(mods);assert.equal(observations.length,count);
});

test('alternate sandbox: scoped filesystem observation records failed directory checks and restores scope',t=>{
  assert.equal(typeof filesystemModule.withDirectoryIdentityObserver,'function');
  const root=path.parse(process.cwd()).root,mods=path.join(root,'SyntheticObserverMissing');let notifications=0,unknown=false;
  const stat=ino=>({dev:1n,ino,isDirectory:()=>true,isSymbolicLink:()=>false});
  t.mock.method(fs,'lstatSync',name=>{if(path.resolve(name)===path.resolve(root))return stat(1n);throw Object.assign(new Error('SYNTHETIC_DENIED'),{code:'EACCES'});});
  assert.throws(()=>filesystemModule.withDirectoryIdentityObserver((name,value)=>{notifications++;if(path.resolve(name)===path.resolve(mods)&&value===null)unknown=true;},()=>IsolatedInstaller.inspectModsRoot(mods)));
  assert.equal(unknown,true);const count=notifications;assert.throws(()=>IsolatedInstaller.inspectModsRoot(mods));assert.equal(notifications,count);
});

test('alternate sandbox: optional ENOENT differs from failed and required directory checks',t=>{
  const volume=path.parse(process.cwd()).root,parent=path.join(volume,'SyntheticOptionalParent'),target=path.join(parent,'SyntheticOptionalData');
  let failure='ENOENT';const events=[];
  const stat=ino=>({dev:1n,ino,isDirectory:()=>true,isSymbolicLink:()=>false});
  t.mock.method(fs,'lstatSync',name=>{
    const location=path.resolve(name);
    if(location===path.resolve(volume))return stat(1n);
    if(location===path.resolve(parent))return stat(2n);
    if(location===path.resolve(target))throw Object.assign(new Error('SYNTHETIC_DIRECTORY_FAILURE'),{code:failure});
    throw new Error('SYNTHETIC_UNEXPECTED_PATH');
  });
  const observe=operation=>filesystemModule.withDirectoryIdentityObserver((name,_identity,kind,optional)=>{
    if(path.resolve(name)===path.resolve(target))events.push({kind,optional});
  },operation);
  assert.equal(observe(()=>IsolatedInstaller.inspectOptionalDirectory(target)),null);
  assert.deepEqual(events,[{kind:'absent',optional:true}]);events.length=0;
  failure='EACCES';
  assert.throws(()=>observe(()=>IsolatedInstaller.inspectOptionalDirectory(target)));
  assert.deepEqual(events,[{kind:'unknown',optional:false}]);events.length=0;
  failure='ENOENT';
  assert.throws(()=>observe(()=>IsolatedInstaller.inspectModsRoot(target)));
  assert.deepEqual(events,[{kind:'unknown',optional:false}]);
});

test('alternate sandbox: intermediate filesystem ABA identity prevents workspace creation',async t=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',startupIntermediate:true});let probes=0;
  const stat=ino=>({dev:1n,ino,isDirectory:()=>true,isSymbolicLink:()=>false});
  t.mock.method(fs,'lstatSync',name=>{if(path.resolve(name)===path.resolve(path.parse(f.mods).root))return stat(1n);
    assert.equal(path.resolve(name),path.resolve(f.mods));return stat(++probes===1?71n:61n);});
  try{await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);}
  finally{f.close();}
});

test('alternate sandbox: guarded ABA observations remain blocked after selecting another destination',async()=>{
  for(const guardedEmpty of [false,true]){
    const f=fixture({mode:'game-mods',oldStatus:'valid',guardedABA:true,guardedEmpty,volumeRootAliasesAlternate:true});try{
      await start(f);const first=await f.command(choose);assert.equal(first.ok,false);assert.equal(f.calls.create,0);f.restoreGuard();
      const selected=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsThird});assert.equal(selected.ok,true,selected.error);
      const saved=f.saved();const later=await f.command(choose);assert.equal(later.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);
    }finally{f.close();}
  }
});

test('alternate sandbox: ordinary destination command cannot silently create a workspace',async()=>{
  const key='No saved test workspace is available. Choose Create new test workspace and confirm the change.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){
    const f=fixture({mode:'game-mods',noSandbox:true,oldStatus:'valid',language});try{
      await start(f);const reply=await f.command({command:'destination',mode:'sandbox',confirmed:true});
      assert.equal(reply.ok,false);assert.equal(reply.error,'TEST_WORKSPACE_EXPLICIT_CREATION_REQUIRED');
      assert.equal(reply.errorText,translate(language,key));assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: ordinary destination command still selects an existing verified workspace',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid'});try{
    await start(f);const reply=await f.command({command:'destination',mode:'sandbox',confirmed:true});
    assert.equal(reply.ok,true,reply.error);assert.equal(f.saved().mode,'sandbox');assert.equal(f.saved().sandbox,f.old);assert.equal(f.calls.create,0);
  }finally{f.close();}
});

test('alternate sandbox: explicit creation works when no prior workspace is saved',async()=>{
  const f=fixture({mode:'game-mods',noSandbox:true,oldStatus:'valid'});try{
    await start(f);const reply=await f.command(choose);assert.equal(reply.ok,true,reply.error);
    assert.equal(f.saved().mode,'sandbox');assert.equal(f.saved().sandbox,f.fresh);assert.equal(f.calls.create,1);
  }finally{f.close();}
});

test('alternate sandbox: ordinary destination refuses creation after a failed unknown Mods selection',async()=>{
  const f=fixture({mode:'game-mods',noSandbox:true,oldStatus:'valid',modsCaseSensitive:true});try{
    await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(selection.ok,false);
    const reply=await f.command({command:'destination',mode:'sandbox',confirmed:true});
    assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: a distinct-volume alias to a Mods descendant is refused in every language',async()=>{
  const key='The test workspace and a selected Mods destination use different volume roots. Isolation cannot be verified; inspect the paths before retrying.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){const f=fixture({oldStatus:'valid',crossVolumeDescendant:true,language});try{
    await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(reply.error,'TEST_WORKSPACE_CROSS_VOLUME_UNVERIFIABLE');
    assert.ok(reply.errorText.includes(translate(language,key)));assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}}
});

test('alternate sandbox: a temporary root inside retained manager backups is refused',async()=>{
  const f=fixture({oldStatus:'valid',tempInsideMetadata:true});try{
    await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: missing manager metadata is rechecked before and after creation',async()=>{
  for(const metadataAppearsAfterCreate of [false,true]){const f=fixture({oldStatus:'valid',metadataMissing:true,metadataAppearsAfterCreate});try{
    await start(f);const reply=await f.command(choose);assert.equal(f.calls.create,1);
    if(metadataAppearsAfterCreate){assert.equal(reply.ok,false);assert.deepEqual(f.saved(),f.original);assert.equal(reply.result.unverifiedSandboxPath,f.fresh);}
    else{assert.equal(reply.ok,true,reply.error);assert.equal(f.saved().sandbox,f.fresh);}
  }finally{f.close();}}
});

test('alternate sandbox: displayed scope avoids unsupported game-loading claims',async()=>{
  const key='Test workspace for development testing. Game loading has not been verified.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){
    const f=fixture({oldStatus:'valid',language});try{await start(f);const reply=await f.command({command:'status'});
      assert.equal(reply.ok,true);assert.equal(reply.result.target.scope,key);assert.equal(reply.result.target.scopeText,translate(language,key));
    }finally{f.close();}
  }
});

test('alternate sandbox: explicit creation remains reachable in the destination dialog',()=>{
  const source=readFileSync('desktop/DevManager.cs','utf8');const dialog=source.slice(source.indexOf('    void ChooseDestination()'),source.indexOf('    void Receive('));
  assert.match(dialog,/buttons\.Controls\.Add\(newSandbox\)/);assert.match(dialog,/"createNewSandbox", true/);assert.match(dialog,/MessageBoxButtons\.YesNo/);
});

test('alternate sandbox: failed recovery identifies the previous workspace in every language',async()=>{
  const key='The last observed test-workspace path was: {0}. Inspect it or choose another verified destination.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){
    const f=fixture({mode:'game-mods',oldStatus:'missing',oldRootMissing:true,language});try{
      await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
      assert.equal(reply.result.previousSandboxPathForInspection,f.old);
      assert.ok(reply.errorText.includes(translate(language,key,f.old)));assert.equal(reply.result.previousSandboxPath,undefined);
    }finally{f.close();}
  }
});

test('alternate sandbox: saved Mods roots must not overlap or alias the temporary root',async()=>{
  for(const options of [{modsOverlap:'same'},{modsOverlap:'ancestor'},{modsOverlap:'descendant'},
    {mode:'game-mods',modsOverlap:'same'},{modsAliasTemp:true},{modsUnknown:true},{modsLink:true}]){
    const f=fixture({...options,oldStatus:'missing'});try{
      await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false,JSON.stringify(options));assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: a changed saved Mods root aborts after creation without saving',async()=>{
  const f=fixture({oldStatus:'missing',modsDynamic:true,modsChangedAfterCreate:true});try{
    await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.create,1);assert.deepEqual(f.saved(),f.original);
    assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);
  }finally{f.close();}
});

test('alternate sandbox: observed case-sensitive Mods path is inspected with its original spelling',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true});try{
    await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,true,reply.error);assert.equal(f.calls.create,1);assert.equal(f.saved().sandbox,f.fresh);
  }finally{f.close();}
});

test('alternate sandbox: aliased or unknown volume roots refuse before creation',async()=>{
  for(const options of [{volumeRootAliasesMods:true},{volumeRootUnknown:true},{volumeRootLink:true}]){
    const f=fixture({...options,oldStatus:'missing'});try{
      await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false,JSON.stringify(options));assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: changed volume-root identity aborts after creation without saving',async()=>{
  const f=fixture({oldStatus:'missing',volumeRootChangedAfterCreate:true});try{
    await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.create,1);assert.deepEqual(f.saved(),f.original);
    assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);
  }finally{f.close();}
});

test('alternate sandbox: inaccessible saved Mods paths are reported for inspection in every language',async()=>{
  const key='The last observed Mods destination was: {0}. Inspect it before retrying.';
  for(const language of ['en','zh-Hant','zh-Hans','ja'])for(const options of [{modsLink:true},{modsUnknown:true},{modsMissing:true}]){
    const f=fixture({...options,language,oldStatus:'missing'});try{
      await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
      assert.equal(reply.result.modsPathForInspection,f.mods);assert.ok(reply.errorText.includes(translate(language,key,f.mods)));
    }finally{f.close();}
  }
});

test('alternate sandbox: rejected case-distinct selection remains observed for volume alias and unknown identity',async()=>{
  for(const modsAlternateUnknown of [false,true]){
    const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,volumeRootAliasesAlternate:true,modsAlternateUnknown});try{
      await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});
      assert.equal(selection.ok,false);assert.deepEqual(f.saved(),f.original);
      const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);
      assert.equal(reply.result.modsPathForInspection,f.modsAlt);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: successful case-distinct alias remains observed if later replaced',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsAlternateSameAsFirst:true});try{
    await start(f);const first=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(first.ok,true,first.error);
    const second=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.mods});assert.equal(second.ok,true,second.error);
    const saved=f.saved();f.changeAlt();
    const rejected=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(rejected.ok,false);
    const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);
    assert.equal(reply.result.modsPathForInspection,f.modsAlt);
  }finally{f.close();}
});

test('alternate sandbox: case-key collisions remain blocked after choosing a third destination',async()=>{
  for(const firstUnknown of [false,true]){
    const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsUnknown:firstUnknown,volumeRootAliasesAlternate:true});try{
      await start(f);const rejected=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(rejected.ok,false);
      const third=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsThird});assert.equal(third.ok,true,third.error);
      const saved=f.saved();const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);
    }finally{f.close();}
  }
});

test('alternate sandbox: failed selection with incomplete observations blocks later workspace creation',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true});try{
    await start(f);const rejected=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(rejected.ok,false);
    const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: absolute created paths are reported even if later path validation fails',async()=>{
  for(const options of [{createInvalidName:true},{createOutside:true}]){
    const f=fixture({...options,oldStatus:'missing'});try{
      await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,1);assert.deepEqual(f.saved(),f.original);
      const expected=options.createInvalidName?f.invalidCreated:f.outsideCreated;
      assert.equal(reply.result.unverifiedSandboxPath,expected);assert.ok(reply.errorText.includes(expected));
    }finally{f.close();}
  }
});

test('alternate sandbox: case-distinct returned paths are reported as unverified on folded-key collision',async()=>{
  const f=fixture({oldStatus:'valid',createCaseVariant:true});try{
    await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,1);assert.deepEqual(f.saved(),f.original);
    assert.equal(reply.result.unverifiedSandboxPath,f.oldCaseVariant);assert.ok(reply.errorText.includes(f.oldCaseVariant));
    assert.notEqual(f.oldCaseVariant,f.old);assert.equal(f.calls.constructor,0);
  }finally{f.close();}
});

test('alternate sandbox: session uncertainty explains inspection and restart in every language',async()=>{
  const key='A previously selected Mods destination remains unverified in this App session. Inspect it and current settings or backups before restarting; missing settings may be recreated with defaults.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){
    const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,language});try{
      await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(selection.ok,false);
      const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(reply.error,'TEST_WORKSPACE_SELECTION_UNCERTAIN');
      assert.ok(reply.errorText.includes(translate(language,key)));assert.equal(reply.result.modsPathForInspection,f.modsAlt);
      assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: an unknown earlier observation survives a later successful selection',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsAlternateSameAsFirst:true,modsAlternateUnknown:true});try{
    await start(f);const first=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(first.ok,false);
    f.resolveAlt();const second=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(second.ok,true,second.error);
    const saved=f.saved();const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);
  }finally{f.close();}
});

test('alternate sandbox: a changed post-selection identity remains blocked',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsAlternateSameAsFirst:true,modsAltChangesOnPost:true});try{
    await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(selection.ok,false);
    const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: a settings failure after destination probing is recorded as uncertain',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsAlternateSameAsFirst:true,saveFailure:true});try{
    await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(selection.ok,false);
    const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: conflicting root and metadata observations remain uncertain',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid',modsCaseSensitive:true,modsAlternateSameAsFirst:true,modsAltMetadataOther:true});try{
    await start(f);const selection=await f.command({command:'destination',mode:'game-mods',confirmed:true,path:f.modsAlt});assert.equal(selection.ok,false);
    const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

/* Retained first-candidate expectation; unknown or linked roots require refusal.
test('alternate sandbox: an unavailable or unsafe old workspace is not reused or touched after explicit replacement',async()=>{
  for(const oldStatus of ['missing','link','unknown']){const f=fixture({oldStatus});try{
    await start(f);const oldProbes=f.calls.oldProbe;const reply=await f.command(choose);
    assert.equal(reply.ok,true,oldStatus);assert.equal(f.saved().sandbox,f.fresh);assert.equal(f.saved().mode,'sandbox');
    assert.equal(reply.result.previousSandboxPath,f.old);assert.equal(f.calls.oldProbe,oldProbes);
    assert.equal(f.calls.create,1);assert.equal(f.calls.constructor,1);assert.equal(f.calls.constructorOptions.expectedPresence,'absent');
    assert.deepEqual(f.calls.constructorOptions.expectedRoot,{dev:1n,ino:41n});
    assert.equal(f.saved().modsRoot,f.original.modsRoot);assert.deepEqual(f.saved().custom,f.original.custom);
  }finally{f.close();}}
});
*/

test('alternate sandbox: missing metadata can be replaced only when the old root remains verifiable',async()=>{
  const f=fixture({oldStatus:'missing'});try{await start(f);const oldProbes=f.calls.oldProbe;const reply=await f.command(choose);
    assert.equal(reply.ok,true);assert.equal(f.saved().sandbox,f.fresh);assert.equal(reply.result.previousSandboxPath,f.old);
    assert.equal(f.calls.oldProbe,oldProbes);assert.equal(f.calls.constructorOptions.expectedPresence,'absent');
    assert.deepEqual(f.calls.constructorOptions.expectedRoot,{dev:1n,ino:41n});assert.deepEqual(f.saved().custom,f.original.custom);
  }finally{f.close();}
});

test('alternate sandbox: untrusted or unidentifiable previous roots refuse before creation',async()=>{
  for(const options of [{savedSandbox:'temp'},{savedSandbox:'ancestor'},{oldStatus:'link'},{oldStatus:'unknown'},{oldStatus:'missing',oldRootMissing:true},{oldStatus:'missing',oldAliasParent:true}]){
    const f=fixture(options);try{await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false,JSON.stringify(options));assert.equal(f.calls.create,0);assert.equal(f.calls.constructor,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: changed unknown-metadata root is not replaced after creation',async()=>{
  const f=fixture({oldStatus:'missing',targetChangedAfterCreate:true});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_IDENTITY_CHANGED');assert.equal(f.calls.create,1);
    assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: disappeared saved settings refuse even when destination fields equal defaults',async()=>{
  for(const defaultsOnly of [false,true]){const f=fixture({mode:'unconfigured',noSandbox:true,noMods:true,defaultsOnly,settingsDisappeared:true});try{
    await start(f);const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(reply.error,'LOCAL_STATE_CHANGED');
    assert.equal(f.calls.create,0);assert.equal(f.settingsPresent(),false);
  }finally{f.close();}}
});

test('alternate sandbox: changed preferences alone are not silently accepted during replacement',async()=>{
  const f=fixture({oldStatus:'missing'});try{await start(f);f.changePreferences();const changed=f.saved();const reply=await f.command(choose);
    /* Retained earlier wording: a preference change does not prove the destination changed.
    assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_SELECTION_CHANGED_EXTERNALLY');assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),changed);
    */
    assert.equal(reply.ok,false);assert.equal(reply.error,'LOCAL_STATE_CHANGED');assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),changed);
    assert.ok(reply.errorText.startsWith(translate('en','Saved settings are missing or changed. Inspect current settings and backups before restarting; a missing file may be recreated with defaults.')));
  }finally{f.close();}
});

test('alternate sandbox: actual settings transaction rejects missing saved state before transformation',()=>{
  const file='synthetic-state.json', lock=file+'.lock';let lockExists=false,transformed=false,stateWrites=0;
  const stat=()=>({isFile:()=>true,isSymbolicLink:()=>false,nlink:1,dev:1,ino:9,size:0});
  const io={lstatSync(name){if(name===lock&&lockExists)return stat();throw Object.assign(new Error('SYNTHETIC_MISSING'),{code:'ENOENT'});},
    openSync(name,flags){assert.equal(name,lock);assert.equal(flags,'wx');lockExists=true;return 1;},fstatSync(){return stat();},closeSync(){},
    unlinkSync(name){assert.equal(name,lock);lockExists=false;},writeFileSync(){stateWrites++;throw new Error('UNEXPECTED_WRITE');},
    renameSync(){stateWrites++;throw new Error('UNEXPECTED_RENAME');}};
  const store=new SettingsStore(file,{io});
  assert.throws(()=>store.update(()=>{transformed=true;return {schema:1,mode:'unconfigured',sandbox:null,modsRoot:null};},{requireExisting:true}),/LOCAL_STATE_CHANGED/);
  assert.equal(transformed,false);assert.equal(stateWrites,0);assert.equal(lockExists,false);
});

test('alternate sandbox: missing or changed settings explanation is localized in every language',async()=>{
  // Retained earlier wording: const key='Saved settings are missing or changed. Review them and restart before retrying.';
  const key='Saved settings are missing or changed. Inspect current settings and backups before restarting; a missing file may be recreated with defaults.';
  for(const language of ['en','zh-Hant','zh-Hans','ja']){
    const f=fixture({mode:'unconfigured',noSandbox:true,noMods:true,settingsDisappeared:true,language});try{
      await start(f);const reply=await f.command(choose);assert.equal(reply.error,'LOCAL_STATE_CHANGED');
      assert.equal(reply.errorText,translate(language,key));assert.equal(f.calls.create,0);
    }finally{f.close();}
  }
});

test('alternate sandbox: replacement requires an explicit boolean confirmation and sandbox mode',async()=>{
  for(const command of [{...choose,confirmed:false},{...choose,confirmed:'yes'},{...choose,mode:'game-mods'}, {...choose,createNewSandbox:'yes'}]){
    const f=fixture({oldStatus:'missing'});try{await start(f);const reply=await f.command(command);
      assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_CONFIRMATION_REQUIRED');assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
    }finally{f.close();}
  }
});

test('alternate sandbox: changed saved settings or a previously observed destination refuse before creation',async()=>{
  for(const scenario of ['settings','destination']){const f=fixture({oldStatus:'valid'});try{await start(f);
    if(scenario==='settings')f.externalChange();else f.changeOld();const expected=f.saved();const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),expected);
    assert.equal(reply.error,scenario==='settings'?'DESTINATION_SELECTION_CHANGED_EXTERNALLY':'DESTINATION_IDENTITY_CHANGED');
  }finally{f.close();}}
});

test('alternate sandbox: destination changed during creation aborts and retains the new path',async()=>{
  const f=fixture({oldStatus:'valid',targetChangedAfterCreate:true});try{await start(f);const reply=await f.command(choose);
    /* Retained earlier assertion: the resulting path may instead be unverified.
    assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_IDENTITY_CHANGED');assert.equal(reply.result.retainedSandboxPath,f.fresh);
    */
    assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_IDENTITY_CHANGED');assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);
    assert.deepEqual(f.saved(),f.original);assert.equal(f.calls.create,1);
  }finally{f.close();}
});

test('alternate sandbox: unsafe or unknown temporary roots refuse before creating a directory',async()=>{
  for(const options of [{tempLink:true},{tempUnknown:true}]){const f=fixture({...options,oldStatus:'missing'});try{await start(f);
    const reply=await f.command(choose);assert.equal(reply.ok,false);assert.equal(f.calls.create,0);assert.equal(f.calls.constructor,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}}
});

test('alternate sandbox: unsafe or changed newly created roots are not adopted and are retained if identifiable',async()=>{
  /* Retained earlier fault list; final reinspection is also covered below.
  for(const options of [{freshLink:true},{freshUnknown:true},{tempChangedAfterCreate:true},{metadataExists:true},{rootChangedAtInitialize:true},
    {newChangedAfterInitialize:true},{newInspectFailure:true},{initializeFailure:true}]){
  */
  for(const options of [{freshLink:true},{freshUnknown:true},{tempChangedAfterCreate:true},{metadataExists:true},{rootChangedAtInitialize:true},
    {newChangedAfterInitialize:true},{newChangedAtFinalProbe:true},{newInspectFailure:true},{initializeFailure:true}]){
    const f=fixture({...options,oldStatus:'missing'});try{await start(f);const reply=await f.command(choose);
      assert.equal(reply.ok,false,JSON.stringify(options));assert.equal(f.calls.create,1);assert.deepEqual(f.saved(),f.original);
      /* Retained original assertion; unsafe paths must be identified as unverified.
      assert.equal(reply.result.retainedSandboxPath,f.fresh);assert.ok(reply.errorText.includes(f.fresh));
      */
      assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);assert.ok(reply.errorText.includes(f.fresh));
    }finally{f.close();}
  }
});

test('alternate sandbox: an old-path reuse or known identity alias is refused before initialization',async()=>{
  for(const options of [{sameOldPath:true},{aliasKnownRoot:true}]){const f=fixture({...options,oldStatus:'valid'});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.constructor,0);assert.deepEqual(f.saved(),f.original);
    if(options.sameOldPath)assert.equal(reply.result.retainedSandboxPath,undefined);
  }finally{f.close();}}
});

test('alternate sandbox: persistence failures retain the new path without overwriting the active or externally changed settings',async()=>{
  for(const options of [{saveFailure:true},{externalChangeAfterTransform:true}]){const f=fixture({...options,oldStatus:'missing'});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(reply.result.retainedSandboxPath,f.fresh);
    assert.equal(f.saved().sandbox,options.externalChangeAfterTransform?f.alternate:f.old);
  }finally{f.close();}}
});

test('alternate sandbox: a committed settings warning reports the new selection instead of claiming failure',async()=>{
  const f=fixture({oldStatus:'missing',committedWarning:true});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,true);assert.equal(f.saved().sandbox,f.fresh);assert.equal(reply.result.previousSandboxPath,f.old);
    assert.equal(reply.result.settingsWarning,'LOCAL_STATE_COMMITTED_REVIEW');assert.equal(reply.result.settingsLockMayRemain,true);
  }finally{f.close();}
});

test('alternate sandbox: a confirmed replacement can switch from a verified other destination',async()=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid'});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,true,reply.error);assert.equal(f.saved().mode,'sandbox');assert.equal(f.saved().sandbox,f.fresh);assert.equal(f.saved().modsRoot,f.mods);
  }finally{f.close();}
});

test('alternate sandbox: production directory inspection rejects synthetic links in the target or ancestor',async t=>{
  t.mock.method(os,'tmpdir',()=>path.join(path.parse(process.cwd()).root,'SyntheticCS1Temp'));
  const target=path.join(path.resolve(os.tmpdir()),'cs1-dev-manager-test-Link123');
  let link=target;const writes=[];
  t.mock.method(fs,'lstatSync',name=>({dev:1n,ino:1n,nlink:1n,size:0n,isDirectory:()=>true,isFile:()=>false,isSymbolicLink:()=>path.resolve(name)===link}));
  for(const name of ['mkdirSync','mkdtempSync','writeFileSync','unlinkSync','rmSync','rmdirSync'])t.mock.method(fs,name,()=>{writes.push(name);throw new Error('UNEXPECTED_WRITE');});
  assert.throws(()=>IsolatedInstaller.inspectModsRoot(target),/Unsafe link or filesystem object/);
  link=path.dirname(target);assert.throws(()=>IsolatedInstaller.inspectModsRoot(target),/Unsafe link or filesystem object/);
  link=path.dirname(path.dirname(target));assert.throws(()=>IsolatedInstaller.inspectModsRoot(target),/Unsafe link or filesystem object/);
  assert.deepEqual(writes,[]);
});

test('alternate sandbox: desktop provides an explicit confirmation and translated recovery messages',()=>{
  const source=readFileSync('desktop/DevManager.cs','utf8');const catalog=JSON.parse(readFileSync('translations.json','utf8'));
  assert.ok(source.includes('createNewSandbox'));assert.ok(source.includes('DialogResult.Yes'));
  const handler=source.slice(source.indexOf('newSandbox.Click += delegate'),source.indexOf('buttons.Controls.Add(newSandbox)'));
  assert.match(handler,/MessageBox\.Show\([\s\S]*?!=\s*DialogResult\.Yes\)\s*return;/);
  assert.match(handler,/Send\("destination",[\s\S]*?\{\s*"confirmed",\s*true\s*\}[\s\S]*?\{\s*"createNewSandbox",\s*true\s*\}/);
  for(const language of ['en','zh-Hant','zh-Hans','ja'])for(const key of ['Create new test workspace',
    'Create a new test workspace and switch the active destination? Any previous workspace is preserved and its path will be shown.',
    'The previous saved test-workspace path was: {0}. This operation did not change it.',
    'A test-workspace path may remain at {0}. Inspect it and saved settings before retrying.'])assert.ok(catalog.languages[language][key],`${language}: ${key}`);
});

test('alternate sandbox: creation failure before a path is returned does not invent a retained path',async()=>{
  const f=fixture({oldStatus:'missing',createFailure:true});try{await start(f);const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(f.calls.create,1);assert.equal(f.calls.constructor,0);
    assert.equal(reply.result.retainedSandboxPath,undefined);assert.equal(reply.result.unverifiedSandboxPath,undefined);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: an observed destination change remains blocked on a subsequent request',async()=>{
  const f=fixture({oldStatus:'valid'});try{await start(f);f.changeOld();
    const first=await f.command(choose);assert.equal(first.ok,false);assert.equal(first.error,'DESTINATION_IDENTITY_CHANGED');
    const second=await f.command(choose);assert.equal(second.ok,false);assert.equal(second.error,'DESTINATION_IDENTITY_CHANGED');
    assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}
});

test('alternate sandbox: changed metadata identity refuses before or after creation',async()=>{
  for(const during of [false,true]){const f=fixture({oldStatus:'valid',oldMetaDynamic:true,targetMetaChangedAfterCreate:during});try{
    await start(f);if(!during)f.changeMeta();const reply=await f.command(choose);
    assert.equal(reply.ok,false);assert.equal(reply.error,'DESTINATION_IDENTITY_CHANGED');assert.equal(f.calls.create,during?1:0);
    if(during)assert.equal(reply.result.unverifiedSandboxPath ?? reply.result.retainedSandboxPath,f.fresh);
    assert.deepEqual(f.saved(),f.original);
  }finally{f.close();}}
});

function realInstallerVirtualFixture(t,scenario){
  const volume=path.parse(process.cwd()).root,selectedMods=path.join(volume,'SyntheticProtectedMods');
  const managerMetadata=metadataForModsDirectory(selectedMods);
  const temp=scenario==='metadata-overlap'?path.join(managerMetadata,'backups'):path.join(volume,'SyntheticCS1VirtualTemp');
  const old=path.join(temp,'cs1-dev-manager-test-Old123'), fresh=path.join(temp,'cs1-dev-manager-test-New456');
  const key=value=>path.resolve(value).toLowerCase(),nodes=new Map(),handles=new Map(),events=[];
  let nextInode=1n,nextFd=10,creates=0;
  const missing=()=>Object.assign(new Error('SYNTHETIC_MISSING'),{code:'ENOENT'});
  const add=(name,directory,bytes=Buffer.alloc(0),link=false,zero=false)=>{
    const node={name:path.resolve(name),directory,bytes:Buffer.from(bytes),link,ino:zero?0n:nextInode++};nodes.set(key(name),node);return node;
  };
  const get=name=>{const value=nodes.get(key(name));if(!value)throw missing();return value;};
  const stat=node=>({dev:1n,ino:node.ino,nlink:1n,size:BigInt(node.bytes.length),
    isFile:()=>!node.directory&&!node.link,isDirectory:()=>node.directory&&!node.link,isSymbolicLink:()=>node.link});
  add(path.parse(temp).root,true);
  if(['metadata-overlap','separate-metadata-missing','separate-metadata-appears'].includes(scenario))add(selectedMods,true);
  if(scenario==='metadata-overlap')add(managerMetadata,true);
  add(temp,true);
  if(scenario==='metadata-overlap')add(path.join(temp,'preserved-backup.bin'),false,Buffer.from('synthetic retained backup'));
  const virtualMods=path.join(path.parse(temp).root,'SyntheticAliasMods');
  if(scenario==='volume-root-alias'){const selected=add(virtualMods,true);selected.ino=get(path.parse(temp).root).ino;}
  if(scenario!=='root-missing'){add(old,true,Buffer.alloc(0),scenario==='root-link',scenario==='identity-unknown');if(scenario!=='root-link')add(path.join(old,'keep.bin'),false,Buffer.from('synthetic old data'));}
  const oldSnapshot=()=>[...nodes.values()].filter(node=>key(node.name)===key(old)||key(node.name).startsWith(key(old)+path.sep))
    .map(node=>[node.name,node.bytes.toString('base64'),node.directory,node.link]).sort((a,b)=>a[0].localeCompare(b[0]));
  t.mock.method(os,'tmpdir',()=>temp);
  t.mock.method(fs,'lstatSync',name=>stat(get(name)));
  t.mock.method(fs,'mkdirSync',name=>{const target=path.resolve(name);assert.ok(key(target).startsWith(key(fresh)+path.sep));
    if(nodes.has(key(target)))throw Object.assign(new Error('SYNTHETIC_EXISTS'),{code:'EEXIST'});get(path.dirname(target));add(target,true);events.push('mkdir');});
  t.mock.method(fs,'openSync',(name,flags)=>{const target=path.resolve(name);let node=nodes.get(key(target));
    if(flags==='wx'){assert.ok(key(target).startsWith(key(fresh)+path.sep));if(node)throw Object.assign(new Error('SYNTHETIC_EXISTS'),{code:'EEXIST'});get(path.dirname(target));node=add(target,false);events.push('create-file');}
    else{assert.equal(flags,'r');node=get(target);}const fd=nextFd++;handles.set(fd,node);return fd;});
  t.mock.method(fs,'fstatSync',fd=>stat(handles.get(fd)));
  t.mock.method(fs,'readSync',(fd,buffer,offset,length,position)=>handles.get(fd).bytes.copy(buffer,offset,position,position+length));
  t.mock.method(fs,'writeFileSync',(fd,value)=>{const node=handles.get(fd);assert.ok(node);node.bytes=Buffer.from(value);});
  t.mock.method(fs,'fsyncSync',()=>{});t.mock.method(fs,'closeSync',fd=>{handles.delete(fd);});
  for(const method of ['mkdtempSync','appendFileSync','renameSync','unlinkSync','rmSync','rmdirSync','copyFileSync','linkSync','symlinkSync','readdirSync'])
    t.mock.method(fs,method,()=>{events.push('unexpected-'+method);throw new Error('UNEXPECTED_REAL_OR_VIRTUAL_IO');});
  let saved={schema:1,mode:'sandbox',sandbox:old,modsRoot:null,preferences:{language:'en',theme:'system'},custom:{keep:true}};
  if(['metadata-overlap','separate-metadata-missing','separate-metadata-appears'].includes(scenario))saved.modsRoot=selectedMods;
  if(scenario==='volume-root-alias')saved.modsRoot=virtualMods;
  const original=structuredClone(saved),input=new PassThrough(),output=new PassThrough(),pending=new Map();let text='',next=1;
  output.on('data',bytes=>{text+=bytes.toString('utf8');let end;while((end=text.indexOf('\n'))>=0){const line=text.slice(0,end);text=text.slice(end+1);if(!line)continue;
    const reply=JSON.parse(line),item=pending.get(reply.id);if(item){pending.delete(reply.id);clearTimeout(item.timer);item.resolve(reply);}}});
  const command=value=>new Promise((resolve,reject)=>{const id=next++,timer=setTimeout(()=>reject(new Error('SYNTHETIC_REPLY_TIMEOUT')),3000);
    pending.set(id,{resolve,reject,timer});input.write(JSON.stringify({...value,id})+'\n');});
  const settings={load:()=>structuredClone(saved),lastLoadResult:{},update(transform,options){assert.equal(options?.requireExisting,true);
    const result=transform(structuredClone(saved));saved=structuredClone(result);events.push('settings-saved');return {state:structuredClone(saved)};}};
  const serviceFactory=()=>({provider:null,sources:new Map(),rows:()=>[],refresh:async()=>{throw new Error('UNEXPECTED_NETWORK');},execute:async()=>{throw new Error('UNEXPECTED_OPERATION');}});
  const createSandbox=()=>{creates++;assert.equal(nodes.has(key(fresh)),false);add(fresh,true);events.push('create-root');
    if(scenario==='separate-metadata-appears')add(managerMetadata,true);
    if(scenario==='changed-during-create')get(old).ino=99n;return fresh;};
  return {old,fresh,temp,input,output,settings,serviceFactory,createSandbox,command,oldSnapshot,events,original,saved:()=>structuredClone(saved),
    creates:()=>creates,has:name=>nodes.has(key(name)),bytes:name=>Buffer.from(get(name).bytes),close:()=>{input.end();output.end();}};
}

for(const scenario of ['metadata-missing','root-missing','root-link','identity-unknown','changed-during-create','volume-root-alias','metadata-overlap','separate-metadata-missing','separate-metadata-appears'])
  test(`alternate sandbox: real installer with virtual filesystem handles ${scenario}`,async t=>{
    const f=realInstallerVirtualFixture(t,scenario);const before=f.oldSnapshot();try{
      await startBackend({settings:f.settings,input:f.input,output:f.output,Installer:IsolatedInstaller,serviceFactory:f.serviceFactory,createSandbox:f.createSandbox});
      const reply=await f.command(choose);
      if(scenario==='metadata-missing'||scenario==='separate-metadata-missing'){
        assert.equal(reply.ok,true);assert.equal(f.creates(),1);assert.equal(f.saved().sandbox,f.fresh);assert.equal(reply.result.previousSandboxPath,f.old);
        const state=JSON.parse(f.bytes(path.join(f.fresh,'.dev-manager','state.json')).toString('utf8'));assert.equal(state.root,f.fresh);
        assert.deepEqual(f.oldSnapshot(),before);assert.equal(f.has(path.join(f.old,'.dev-manager')),false);
      }else{
        assert.equal(reply.ok,false);assert.equal(f.creates(),['changed-during-create','separate-metadata-appears'].includes(scenario)?1:0);assert.deepEqual(f.saved(),f.original);
        if(['changed-during-create','separate-metadata-appears'].includes(scenario)){assert.equal(reply.result.unverifiedSandboxPath,f.fresh);assert.equal(f.has(f.fresh),true);}
      }
      assert.equal(f.events.some(event=>event.startsWith('unexpected-')),false);
      if(scenario==='metadata-overlap')assert.equal(f.bytes(path.join(f.temp,'preserved-backup.bin')).toString(),'synthetic retained backup');
    }finally{f.close();}
  });

test('alternate sandbox: sibling manager metadata A-to-B-to-A blocks creation with missing B metadata',async t=>{
  const f=fixture({mode:'game-mods',oldStatus:'valid'}),metadata=metadataForModsDirectory(f.mods),volume=path.parse(process.cwd()).root;
  let probes=0;const sequence=[91n,92n,91n,91n];
  const stat=ino=>({dev:1n,ino,isDirectory:()=>true,isSymbolicLink:()=>false});
  t.mock.method(fs,'lstatSync',name=>{
    const location=path.resolve(name);
    if(location===path.resolve(volume))return stat(1n);
    if(location===path.resolve(metadata))return stat(sequence[Math.min(probes++,sequence.length-1)]);
    throw new Error('SYNTHETIC_UNEXPECTED_PATH');
  });
  const originalForModsDirectory=f.Installer.forModsDirectory;
  t.mock.method(f.Installer,'forModsDirectory',(location,options)=>{
    IsolatedInstaller.inspectModsRoot(metadata);IsolatedInstaller.inspectModsRoot(metadata);
    return originalForModsDirectory.call(f.Installer,location,options);
  });
  try{
    await start(f);const saved=f.saved(),reply=await f.command(choose);
    assert.equal(reply.ok,false,JSON.stringify(reply));assert.equal(reply.error,'DESTINATION_IDENTITY_CHANGED');
    assert.ok(probes>=3);assert.equal(f.calls.create,0);assert.deepEqual(f.saved(),saved);assert.deepEqual(f.calls.events,[]);
  }finally{f.close();}
});
