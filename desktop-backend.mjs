// Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isDeepStrictEqual } from 'node:util';
import { IsolatedInstaller, metadataForModsDirectory } from './filesystem.mjs';
import { withDirectoryIdentityObserver } from './filesystem.mjs';
import { DesktopService } from './desktop-service.mjs';
import { moduleRegistry, sourceProviders, defaultSourceProvider } from './registry.mjs';
import { makeGitHubApiRequest, GitHubRequestPool, makeAssetTransport } from './https-source.mjs';
import { resolveGitHubPolicy } from './module-policy.mjs';
import { BundleSource } from './bundle-source.mjs';
import { allowedInstallationAsset } from './asset-policy.mjs';
import {mergePresentationPreferences} from './preferences.mjs';
import {localizeReply} from './localization.mjs';
import {SettingsStore} from './settings-store.mjs';

const runFile = promisify(execFile);
const appRoot = path.dirname(fileURLToPath(import.meta.url));
const statePath = path.join(appRoot, '.desktop-state.json');
const settingsStore=new SettingsStore(statePath);
const helper = process.env.DEV_MANAGER_NATIVE_HELPER ?? path.join(appRoot, 'desktop', 'portable', 'DevManager.exe');
let state;
function getInstaller(create, Installer = IsolatedInstaller) {
  if (state.mode === 'unconfigured') return null;
  if (state.mode === 'sandbox' && !create) return Installer.inspectSandbox(state.sandbox);
  const expected = arguments[2];
  if (state.mode === 'sandbox' && create) return Installer.openExistingSandbox(state.sandbox, expected ?? undefined);
  if (state.mode === 'game-mods' && expected === null && arguments[3])
    return Installer.forModsDirectory(state.modsRoot, { confirmed: true, create, expectedPresence: 'absent', expectedRoot: arguments[3] });
  if (state.mode === 'game-mods' && expected !== undefined)
    return Installer.forModsDirectory(state.modsRoot, { confirmed: true, create,
      expectedPresence: expected === null ? 'absent' : 'existing', expectedIdentity: expected ?? undefined });
  return state.mode === 'sandbox' ? new Installer(state.sandbox) :
    Installer.forModsDirectory(state.modsRoot, { confirmed: true, create });
}
// Keep a destination identity across asynchronous source checks; changed or unobservable identities fail closed.
function destinationSnapshot(installer) {
  if (installer === null) return null;
  const capture = identity => {
    if (identity && typeof identity.dev === 'bigint' && identity.dev <= 0n) throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
    if (!identity || typeof identity.dev !== 'bigint' || typeof identity.ino !== 'bigint' || identity.ino <= 0n)
      throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
    return { dev: identity.dev, ino: identity.ino };
  };
  return { root: capture(installer.rootIdentity), meta: capture(installer.metaIdentity) };
}
function missingMetadataRootSnapshot(Installer, root) {
  const identity = Installer.inspectModsRoot(root);
  if (!identity || typeof identity.dev !== 'bigint' || typeof identity.ino !== 'bigint' || identity.dev <= 0n || identity.ino <= 0n)
    throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
  return { dev: identity.dev, ino: identity.ino };
}
function volumeRootSnapshot(Installer, root) {
  const identity=typeof Installer.inspectVolumeRoot==='function'?Installer.inspectVolumeRoot(root):fs.lstatSync(root,{bigint:true});
  if(!identity||typeof identity.dev!=='bigint'||typeof identity.ino!=='bigint'||identity.dev<=0n||identity.ino<=0n||
      typeof identity.isDirectory!=='function'||!identity.isDirectory()||typeof identity.isSymbolicLink!=='function'||identity.isSymbolicLink())
    throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
  return {dev:identity.dev,ino:identity.ino};
}
function directoryOrVolumeSnapshot(Installer,root) {
  return root===path.parse(root).root?volumeRootSnapshot(Installer,root):missingMetadataRootSnapshot(Installer,root);
}
function optionalDirectorySnapshot(Installer,root) {
  let identity;
  if(typeof Installer.inspectOptionalDirectory==='function')identity=Installer.inspectOptionalDirectory(root);
  else {
    try{return directoryOrVolumeSnapshot(Installer,root);}
    catch(error){if(error?.code==='ENOENT')return null;throw error;}
  }
  if(identity===null)return null;
  if(typeof identity.dev!=='bigint'||typeof identity.ino!=='bigint'||identity.dev<=0n||identity.ino<=0n||
      typeof identity.isDirectory!=='function'||!identity.isDirectory()||typeof identity.isSymbolicLink!=='function'||identity.isSymbolicLink())
    throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
  return {dev:identity.dev,ino:identity.ino};
}
function sameRoot(a, b) { return !!a && !!b && a.dev === b.dev && a.ino === b.ino; }
/* Retained earlier preflight observation; not executed.
function observeUnverifiedMods(Installer, root) {
  let rootIdentity; let identity;
  try { rootIdentity = missingMetadataRootSnapshot(Installer, root); } catch {}
  try { identity = destinationSnapshot(Installer.inspectModsMetadataIdentity(root)); } catch {}
  if (!rootIdentity || !identity || !sameRoot(rootIdentity, identity.root)) identity = null;
  return { root: rootIdentity ?? null, identity };
}
*/
function observeUnverifiedMods(Installer, root) {
  let rootIdentity; let identity; let presence = 'unknown';
  const collect=typeof arguments[2]==='function'?arguments[2]:undefined;
  try { rootIdentity = missingMetadataRootSnapshot(Installer, root); } catch {}
  if(collect)collect(rootIdentity??null);
  try {
    /* Retained original metadata probe; the tracked version records its root before validating metadata.
    identity = destinationSnapshot(Installer.inspectModsMetadataIdentity(root));
    */
    const inspected=Installer.inspectModsMetadataIdentity(root);
    if(collect)collect(inspected?.rootIdentity??null);
    identity=destinationSnapshot(inspected);
    if(collect)collect(identity?.root??null);
    if (rootIdentity && identity && sameRoot(rootIdentity, identity.root)) presence = 'present';
    else identity = null;
  } catch (error) {
    if(collect&&error?.code!=='ENOENT')collect(null);
    if (rootIdentity && error?.code === 'ENOENT') presence = 'absent';
  }
  return { root: rootIdentity ?? null, identity: identity ?? null, presence };
}
function sameDestination(a, b) {
  return a.root.dev === b.root.dev && a.root.ino === b.root.ino &&
    a.meta.dev === b.meta.dev && a.meta.ino === b.meta.ino;
}
function assertMetadataPreflight(before, observation, rootIdentity) {
  if (before?.root && !sameRoot(before.root, rootIdentity)) throw new Error('DESTINATION_IDENTITY_CHANGED');
  if (before?.presence === 'unknown') throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
  if (before?.presence === 'absent' && observation !== null) throw new Error('DESTINATION_IDENTITY_CHANGED');
  if (before?.identity && (!observation || !sameDestination(before.identity, observation)))
    throw new Error('DESTINATION_IDENTITY_CHANGED');
}
export async function inspectAssembly(file, expected, helperPath = helper) {
  const { stdout } = await runFile(helperPath, ['--inspect', file], { windowsHide: true, timeout: 5000, maxBuffer: 65536 });
  const result = JSON.parse(stdout.trim());
  return result.ok === true && result.name === expected;
}
async function gameClosed() {
  if (process.platform !== 'win32') return false;
  try { const { stdout } = await runFile(helper, ['--game-running'], { windowsHide: true, timeout: 5000, maxBuffer: 4096 });
    return JSON.parse(stdout.trim()).running === false; } catch { return false; }
}
async function inspectPackage(pkg, module) {
  for (const file of pkg.files) {
    if (file.path.includes('/')) return false;
    if(!file.path.toLowerCase().endsWith('.dll')) {
      if(!module.runtimeAssetNames.includes(file.path) || !allowedInstallationAsset(file.path,null))return false;
      continue;
    }
    const expected = file.path === `${module.assembly}.dll` ? module.assembly :
      module.expectedAssemblies?.[file.path] ?? (module.runtimeAssetNames.includes(file.path) ? file.path.slice(0, -4) : null);
    if (!expected || !allowedInstallationAsset(file.path,expected) || !await inspectAssemblyBytes(file.bytes, expected)) return false;
  }
  return true;
}
export function inspectAssemblyBytes(bytes, expected, helperPath = helper) {
  return new Promise(resolve => {
    const child = execFile(helperPath, ['--inspect-stdin'], { windowsHide: true, timeout: 5000, maxBuffer: 65536 }, (error, stdout) => {
      if (error) return resolve(false);
      try { const result = JSON.parse(stdout.trim()); resolve(result.ok === true && result.name === expected); } catch { resolve(false); }
    });
    child.stdin.on('error', () => {}); child.stdin.end(bytes.toString('base64'));
  });
}
export function inspectZipBytes(bytes, helperPath = helper) {
  return new Promise((resolve,reject)=>{
    const child=execFile(helperPath,['--unzip-stdin'],{windowsHide:true,timeout:15000,maxBuffer:110*1024*1024},(error,stdout)=>{
      if(error)return reject(new Error('BUNDLE_ARCHIVE_UNAVAILABLE'));
      try{const value=JSON.parse(stdout.trim());if(!value.ok)throw new Error();resolve(value.entries);}catch{reject(new Error('BUNDLE_ARCHIVE_INVALID'));}
    });child.stdin.on('error',()=>{});child.stdin.end(bytes.toString('base64'));
  });
}
function targetInfo(unavailable = false) {
  if (state.mode === 'unconfigured') return { mode: state.mode, path: '', scope: 'Choose your existing game Mods folder in Destination to enable file operations. The test workspace is optional.' };
  if (unavailable) {
    const selected = state.mode === 'sandbox' ? state.sandbox : state.modsRoot;
    return { mode: state.mode, path: typeof selected === 'string' ? selected : '', unavailable: true };
  }
  return { mode: state.mode, path: state.mode === 'sandbox' ? state.sandbox : state.modsRoot,
    backupPath:state.mode==='game-mods'?metadataForModsDirectory(state.modsRoot):'',
    scope: state.mode === 'sandbox' ? 'Test workspace only. These files are not loaded by the game.' :
      `Only CS1DevManager-<module> folders directly under Mods are managed. Retained backups: ${metadataForModsDirectory(state.modsRoot)}` };
}

export async function startBackend({ settings = settingsStore, input = process.stdin, output = process.stdout,
  Installer = IsolatedInstaller, serviceFactory = options => new DesktopService(options),
  createSandbox = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cs1-dev-manager-test-')) } = {}) {
  state = settings.load();
  const selectedModsRoots = [],observedDirectoryIdentities=[];
  let unattributedIdentityUncertainty=false;
  const rememberSelectedModsRoot = (root,before) => {
    if(typeof root!=='string'||!path.isAbsolute(root)||root.startsWith('\\\\')){unattributedIdentityUncertainty=true;return;}
    const location=path.resolve(root),candidate=before?.root;
    const identity=candidate&&typeof candidate.dev==='bigint'&&typeof candidate.ino==='bigint'&&candidate.dev>0n&&candidate.ino>0n?
      {dev:candidate.dev,ino:candidate.ino}:null;
    const previous=selectedModsRoots.some(entry=>entry.location===location&&
      (sameRoot(entry.root,identity)||!entry.root&&!identity));
    if(!previous)selectedModsRoots.push({location,root:identity});
  };
  const identityKey=location=>process.platform==='win32'?path.resolve(location).toLowerCase():path.resolve(location);
  const rememberDirectoryIdentity=(location,stat,kind='present',optional=false)=>{
    if(typeof location!=='string'||!path.isAbsolute(location)){unattributedIdentityUncertainty=true;return;}
    const absolute=path.resolve(location),valid=stat&&typeof stat.dev==='bigint'&&typeof stat.ino==='bigint'&&stat.dev>0n&&stat.ino>0n&&
      typeof stat.isDirectory==='function'&&stat.isDirectory()&&typeof stat.isSymbolicLink==='function'&&!stat.isSymbolicLink();
    const eventKind=kind==='present'&&!valid||kind==='absent'&&!optional?'unknown':kind;
    const entry={location:absolute,key:identityKey(absolute),identity:eventKind==='present'?{dev:stat.dev,ino:stat.ino}:null,
      kind:eventKind,optional:optional===true,authorizedCreation:false};
    observedDirectoryIdentities.push(entry);return entry;
  };
  const observeInstallerCall=(root,operation,{allowMetadataCreation=false,metadataLocation}={})=>{
    if(typeof root!=='string'||!path.isAbsolute(root)||root.startsWith('\\\\'))return operation();
    const rootPath=path.resolve(root),watched=new Set();
    const metadataRoots=[metadataForModsDirectory(rootPath),path.join(rootPath,'.dev-manager')].map(value=>path.resolve(value));
    const scopes=[rootPath,...metadataRoots,...metadataRoots.flatMap(value=>[path.join(value,'staging'),path.join(value,'backups')])];
    for(const scope of scopes)for(let part=scope;;part=path.dirname(part)){watched.add(identityKey(part));if(part===path.parse(part).root)break;}
    const start=observedDirectoryIdentities.length;
    const value=withDirectoryIdentityObserver((location,stat,kind='present',optional=false)=>{
      if(typeof location!=='string'||!path.isAbsolute(location)){unattributedIdentityUncertainty=true;return;}
      if(watched.has(identityKey(location)))rememberDirectoryIdentity(location,stat,kind,optional);
    },operation);
    if(allowMetadataCreation){
      const key=identityKey(metadataLocation),before=observedDirectoryIdentities.slice(0,start).filter(entry=>entry.key===key);
      const during=observedDirectoryIdentities.slice(start).filter(entry=>entry.key===key);
      if(before.some(entry=>entry.kind==='unknown'))throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
      if(before.some(entry=>entry.kind==='present'))throw new Error('DESTINATION_IDENTITY_CHANGED');
      if(during.some(entry=>entry.kind==='unknown'))throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
      const created=during.filter(entry=>entry.kind==='present'),expected=value?.metaIdentity;
      if(created.length){
        if(!expected||typeof expected.dev!=='bigint'||typeof expected.ino!=='bigint'||created.some(entry=>!sameRoot(entry.identity,expected)))
          throw new Error('DESTINATION_IDENTITY_CHANGED');
        const first=during.find(entry=>entry.kind==='present');first.authorizedCreation=true;
      }
    }
    return value;
  };
  const rawInstaller=Installer;
  const observedMethods=new Set(['inspectModsRoot','inspectVolumeRoot','inspectOptionalDirectory','inspectModsMetadataIdentity','forModsDirectory','inspectSandbox','openExistingSandbox']);
  Installer=new Proxy(rawInstaller,{
    get(target,name,receiver){const value=Reflect.get(target,name,receiver);
      return observedMethods.has(name)&&typeof value==='function'?function(root,...args){
        const options=args[0]??{},validRoot=typeof root==='string'&&path.isAbsolute(root)&&!root.startsWith('\\\\');
        const allowMetadataCreation=validRoot&&name==='forModsDirectory'&&options.create===true&&options.expectedPresence==='absent';
        return observeInstallerCall(root,()=>Reflect.apply(value,target,[root,...args]),
          {allowMetadataCreation,metadataLocation:validRoot?(name==='forModsDirectory'?metadataForModsDirectory(root):path.join(root,'.dev-manager')):undefined});
      }:value;},
    construct(target,args){const validRoot=typeof args[0]==='string'&&path.isAbsolute(args[0])&&!args[0].startsWith('\\\\');
      return observeInstallerCall(args[0],()=>Reflect.construct(target,args,target),
        {allowMetadataCreation:validRoot&&args[1]?.expectedPresence==='absent',metadataLocation:validRoot?path.join(args[0],'.dev-manager'):undefined});}
  });
  const assertObservedDirectoryHistory=()=>{
    if(unattributedIdentityUncertainty)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
    const seen=new Map();
    for(const entry of observedDirectoryIdentities){
      if(entry.kind==='unknown')throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
      const previous=seen.get(entry.key);
      if(entry.kind==='absent'){
        if(!entry.optional)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
        if(previous?.kind==='present')throw new Error('DESTINATION_IDENTITY_CHANGED');
        if(!previous)seen.set(entry.key,{kind:'absent'});
        continue;
      }
      if(entry.kind!=='present'||!entry.identity)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
      if(previous?.kind==='absent'&&!entry.authorizedCreation)throw new Error('DESTINATION_IDENTITY_CHANGED');
      if(previous?.kind==='present'&&!sameRoot(previous.identity,entry.identity))throw new Error('DESTINATION_IDENTITY_CHANGED');
      seen.set(entry.key,{kind:'present',identity:entry.identity});
    }
  };
  const verifyObservedDirectoryHistory=()=>{
    assertObservedDirectoryHistory();
    const latest=new Map();for(const entry of observedDirectoryIdentities)latest.set(entry.key,entry);
    for(const entry of latest.values()){
      if(entry.kind==='absent'){
        if(optionalDirectorySnapshot(Installer,entry.location)!==null)throw new Error('DESTINATION_IDENTITY_CHANGED');
      }else if(!sameRoot(entry.identity,directoryOrVolumeSnapshot(Installer,entry.location)))throw new Error('DESTINATION_IDENTITY_CHANGED');
    }
    assertObservedDirectoryHistory();
  };
  let destinationUnavailable = false;
  // Retained initial probe before destination identity tracking: try { getInstaller(false, Installer); } catch { destinationUnavailable = true; }
  let destinationObservation;
  let missingRootObservation;
  let startupMetadataBefore;
  if (state.mode === 'game-mods') {
    // Retained metadata-only probe: try { startupMetadataBefore = destinationSnapshot(Installer.inspectModsMetadataIdentity(state.modsRoot)); } catch {}
    /* Retained original preflight; the tracked call below records each observed identity.
    startupMetadataBefore = observeUnverifiedMods(Installer, state.modsRoot);
    */
    startupMetadataBefore=observeUnverifiedMods(Installer,state.modsRoot,identity=>rememberSelectedModsRoot(state.modsRoot,{root:identity}));
  }
  // Retained original identity probe: try { destinationObservation = destinationSnapshot(getInstaller(false, Installer)); } catch { destinationUnavailable = true; }
  try {
    /* Retained original startup call; record its raw root before metadata validation.
    destinationObservation = destinationSnapshot(getInstaller(false, Installer));
    */
    const startupInstaller=getInstaller(false,Installer);
    if(state.mode==='game-mods'&&startupInstaller)rememberSelectedModsRoot(state.modsRoot,{root:startupInstaller.rootIdentity});
    destinationObservation=destinationSnapshot(startupInstaller);
    if (state.mode === 'game-mods' && destinationObservation === null)
      missingRootObservation = missingMetadataRootSnapshot(Installer, state.modsRoot);
    if(state.mode==='game-mods'&&destinationObservation===null)rememberSelectedModsRoot(state.modsRoot,{root:missingRootObservation});
    if (state.mode === 'game-mods')
      assertMetadataPreflight(startupMetadataBefore, destinationObservation, destinationObservation?.root ?? missingRootObservation);
  /* Retained original startup catch.
  } catch { destinationUnavailable = true; }
  */
  } catch { destinationUnavailable=true;if(state.mode==='game-mods')rememberSelectedModsRoot(state.modsRoot,{root:null}); }
  // Preserve observations for the whole session, including across destination switches.
  const observedModsDestinations = [];
  const modsKey = root => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);
  /* Retained initial present-only history candidate; not executed.
  const rememberModsDestination = (root, observation) => {
    if (!observation) return;
    const key = modsKey(root);
    const previous = observedModsDestinations.find(entry => entry.key === key || sameRoot(entry.observation.root, observation.root));
    if (previous && !sameDestination(previous.observation, observation)) throw new Error('DESTINATION_IDENTITY_CHANGED');
    if (!previous) observedModsDestinations.push({ key, observation });
  };
  const findObservedModsDestination = root => {
    const key = modsKey(root);
    const byPath = observedModsDestinations.find(entry => entry.key === key);
    if (byPath || observedModsDestinations.length === 0) return byPath;
    const identity = missingMetadataRootSnapshot(Installer, root);
    return observedModsDestinations.find(entry => sameRoot(entry.observation.root, identity));
  };
  if (state.mode === 'game-mods' && destinationObservation) rememberModsDestination(state.modsRoot, destinationObservation);
  */
  const rememberModsDestination = (root, observation, absentRoot, allowInitialization = false) => {
    const identity = observation ? observation.root : absentRoot;
    if (!identity) throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
    const key = modsKey(root);
    const previous = observedModsDestinations.find(entry => entry.key === key) ??
      observedModsDestinations.find(entry => sameRoot(entry.root, identity));
    if (previous && !sameRoot(previous.root, identity)) throw new Error('DESTINATION_IDENTITY_CHANGED');
    if (previous && previous.observation && (!observation || !sameDestination(previous.observation, observation)))
      throw new Error('DESTINATION_IDENTITY_CHANGED');
    if (previous && !previous.observation && observation && !allowInitialization)
      throw new Error('DESTINATION_IDENTITY_CHANGED');
    if (previous && !previous.observation && observation && allowInitialization)
      for (const entry of observedModsDestinations) if (sameRoot(entry.root, identity)) entry.observation = observation;
    if (!observedModsDestinations.some(entry => entry.key === key))
      observedModsDestinations.push({ key, root: identity, observation });
    const observedPath=observedModsDestinations.find(entry=>entry.key===key);
    if(observedPath&&typeof observedPath.location!=='string')observedPath.location=path.resolve(root);
  };
  const findObservedModsDestination = root => {
    const key = modsKey(root);
    const byPath = observedModsDestinations.find(entry => entry.key === key);
    if (byPath || observedModsDestinations.length === 0) return byPath;
    const identity = missingMetadataRootSnapshot(Installer, root);
    rememberSelectedModsRoot(root,{root:identity});
    return observedModsDestinations.find(entry => sameRoot(entry.root, identity));
  };
  if (!destinationUnavailable)
  if (state.mode === 'game-mods' && destinationObservation !== undefined)
    if (destinationObservation !== null || missingRootObservation)
    rememberModsDestination(state.modsRoot, destinationObservation, missingRootObservation);
  // Preserve the last verified sandbox identity even when another destination is selected.
  const observedSandboxes = [];
  const sandboxKey = root => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);
  const unverifiedSandboxes = new Set();
  const markUnverifiedSandbox = root => {
    if (typeof root === 'string' && path.isAbsolute(root)) unverifiedSandboxes.add(sandboxKey(root));
  };
  const rememberSandbox = (root, observation) => {
    if (!observation) throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
    const key = sandboxKey(root);
    const prior = observedSandboxes.find(entry => entry.key === key) ??
      observedSandboxes.find(entry => sameRoot(entry.observation.root, observation.root));
    if (prior && !sameDestination(prior.observation, observation)) throw new Error('DESTINATION_IDENTITY_CHANGED');
    if (!observedSandboxes.some(entry => entry.key === key)) observedSandboxes.push({ key, observation });
  };
  if (state.mode === 'sandbox' && destinationObservation) rememberSandbox(state.sandbox, destinationObservation);
  if (state.mode === 'sandbox' && destinationUnavailable) markUnverifiedSandbox(state.sandbox);
  // A failed complete validation is unknown, never proof of absent metadata.
  const unverifiedModsDestinations = [];
  const rememberUnverifiedMods = (root, before) => {
    if (typeof root !== 'string' || !path.isAbsolute(root) || root.startsWith('\\\\')) return;
    const key = modsKey(root);
    if (unverifiedModsDestinations.some(entry => entry.key === key && !entry.resolved)) return;
    /* Retained metadata-only unknown observation; not executed.
    let after;
    try { after = destinationSnapshot(Installer.inspectModsMetadataIdentity(root)); } catch {}
    const identity = before && after && sameDestination(before, after) ? before : null;
    unverifiedModsDestinations.push({ key, identity, resolved: false });
    */
    /* Retained original post-probe.
    const after = observeUnverifiedMods(Installer, root);
    */
    const after=observeUnverifiedMods(Installer,root,identity=>rememberSelectedModsRoot(root,{root:identity}));
    const rootIdentity = before?.root && after.root && sameRoot(before.root, after.root) ? before.root : null;
    const identity = rootIdentity && before.identity && after.identity && sameDestination(before.identity, after.identity) ? before.identity : null;
    unverifiedModsDestinations.push({ key, root: rootIdentity, identity, resolved: false });
    unverifiedModsDestinations[unverifiedModsDestinations.length-1].location=path.resolve(root);
  };
  const findUnverifiedMods = root => {
    const active = unverifiedModsDestinations.filter(entry => !entry.resolved);
    const byPath = active.find(entry => entry.key === modsKey(root));
    if (byPath) return byPath;
    /* Retained metadata-only alias lookup; not executed.
    const bound = active.filter(entry => entry.identity);
    if (!bound.length) return undefined;
    const identity = missingMetadataRootSnapshot(Installer, root);
    return bound.find(entry => sameRoot(entry.identity.root, identity));
    */
    const bound = active.filter(entry => entry.root);
    if (!bound.length) return undefined;
    const identity = missingMetadataRootSnapshot(Installer, root);
    rememberSelectedModsRoot(root,{root:identity});
    return bound.find(entry => sameRoot(entry.root, identity));
  };
  if (state.mode === 'game-mods' && destinationUnavailable)
    rememberUnverifiedMods(state.modsRoot, startupMetadataBefore);
  let startupWarning=settings.lastLoadResult?.warning;let startupLock=settings.lastLoadResult?.lockMayRemain;
  const pool = new GitHubRequestPool(makeGitHubApiRequest('KingsleyHK0323/Cities_Skylines_1_Modpack'));
  const send = value => {if(value.result?.settingsRecoveryCleared===true){startupWarning=undefined;startupLock=undefined;}if(value.result&&startupWarning)value={...value,result:{...value.result,settingsWarning:value.result.settingsWarning??startupWarning,settingsLockMayRemain:value.result.settingsLockMayRemain??startupLock}};output.write(JSON.stringify(localizeReply(value,state)) + '\n');};
  const assetTransport=makeAssetTransport('KingsleyHK0323/Cities_Skylines_1_Modpack');
  const bundles=new BundleSource({registry:moduleRegistry,request:pool.request.bind(pool),transport:assetTransport,inspectArchive:inspectZipBytes});
  const guardedInstaller = create => {
    if (destinationUnavailable) throw new Error('DESTINATION_UNAVAILABLE');
    // Retained pre-identity guard: try { return getInstaller(create, Installer); }
    try {
      // Retained original call: const installer = getInstaller(create, Installer, destinationObservation);
      const installer = getInstaller(create, Installer, destinationObservation, missingRootObservation);
      if(state.mode==='game-mods'&&installer)rememberSelectedModsRoot(state.modsRoot,{root:installer.rootIdentity});
      const current = destinationSnapshot(installer);
      if(state.mode==='game-mods'&&current===null){
        const observedEmptyRoot=missingMetadataRootSnapshot(Installer,state.modsRoot);
        rememberSelectedModsRoot(state.modsRoot,{root:observedEmptyRoot});
      }
      if (destinationObservation === null && state.mode === 'game-mods') {
        const currentRoot = current === null ? missingMetadataRootSnapshot(Installer, state.modsRoot) : current.root;
        if (!sameRoot(missingRootObservation, currentRoot)) throw new Error('DESTINATION_IDENTITY_CHANGED');
      }
      if (destinationObservation !== undefined &&
          (destinationObservation === null ? current !== null && !create : current === null || !sameDestination(destinationObservation, current)))
        throw new Error('DESTINATION_IDENTITY_CHANGED');
      // Retained present-only observation: if (state.mode === 'game-mods' && current !== null) rememberModsDestination(state.modsRoot, current);
      if (state.mode === 'game-mods')
        rememberModsDestination(state.modsRoot, current, missingRootObservation, create && destinationObservation === null);
      if (state.mode === 'sandbox') rememberSandbox(state.sandbox, current);
      destinationObservation = current;
      if (current !== null) missingRootObservation = undefined;
      return installer;
    }
    /* Retained original failure handling.
    catch (error) { destinationUnavailable = true; throw error; }
    */
    catch (error) {
      if(state.mode==='game-mods'){
        observeUnverifiedMods(Installer,state.modsRoot,identity=>rememberSelectedModsRoot(state.modsRoot,{root:identity}));
        rememberSelectedModsRoot(state.modsRoot,{root:null});
      }
      destinationUnavailable=true;throw error;
    }
  };
  const service = serviceFactory({ request: pool.request.bind(pool), getInstaller: guardedInstaller, inspectPackage, assertGameClosed: gameClosed,
    targetReady: () => state.mode !== 'unconfigured' && !destinationUnavailable,
    resolvePolicy: module => resolveGitHubPolicy(module, pool.request.bind(pool)),
    assetTransport,loadBundle:()=>bundles.load(), beginRefresh: () => pool.beginRefresh(),
    rateStatus: () => pool.status(), progress: text => send({ event: 'progress', text }) });
  service.provider=defaultSourceProvider;
  const reader = readline.createInterface({ input, crlfDelay: Infinity }); let queue = Promise.resolve();
  reader.on('line', line => {
    queue = queue.then(async () => {
      let command;
      let retainedSandboxPath;
      // Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
      let unverifiedSandboxPath;
      let previousSandboxPathForInspection;
      let modsPathForInspection;
      let selectedModsPathInCommand;
      try {
        if (line.length > 16384) throw new Error('COMMAND_TOO_LARGE'); command = JSON.parse(line);
        let result;
        if (command.command === 'status') result = { rows: service.rows(), providers: sourceProviders };
        else if (command.command === 'refresh') result = await service.refresh();
        else if(command.command==='source') {
          if(!sourceProviders.some(source=>source.id===command.provider&&source.enabled))throw new Error('INVALID_SOURCE_PROVIDER');
          service.provider=command.provider;service.sources.clear();result=await service.refresh();
        }
        else if (['install', 'update', 'uninstall'].includes(command.command)) result = await service.execute(command.command, command.modules);
        else if(command.command==='preferences'){
          try{
            const saved=settings.update(current=>{
              const destination=value=>JSON.stringify([value.mode,value.sandbox??null,value.modsRoot??null]);
              if(destination(current)!==destination(state))throw new Error('DESTINATION_CHANGED_EXTERNALLY');
              return mergePresentationPreferences(current,command.preferences);
            });
            state=saved.state;result={rows:service.rows(),providers:sourceProviders,settingsWarning:saved.warning,settingsLockMayRemain:saved.lockMayRemain,settingsRecoveryCleared:!saved.warning&&!saved.lockMayRemain};
          }catch(error){if(!['INVALID_PRESENTATION_PREFERENCES','EXISTING_PREFERENCES_REQUIRE_INSPECTION','LOCAL_STATE_BUSY','LOCAL_STATE_OVERSIZED','LOCAL_STATE_RECOVERY_REQUIRED','DESTINATION_CHANGED_EXTERNALLY'].includes(error.message))throw new Error('PREFERENCES_SAVE_FAILED');throw error;}
        }
        else if (command.command === 'destination' && Object.hasOwn(command,'createNewSandbox')) {
          if (command.createNewSandbox !== true || command.confirmed !== true || command.mode !== 'sandbox')
            throw new Error('DESTINATION_CONFIRMATION_REQUIRED');
          previousSandboxPathForInspection=typeof state.sandbox==='string'?state.sandbox:undefined;
          // Recheck a previously observed active destination; an unknown old sandbox is never adopted.
          const guardActiveDestination = () => {
            if (state.mode === 'unconfigured') return;
            if (destinationUnavailable) {
              if (destinationObservation !== undefined) throw new Error('DESTINATION_IDENTITY_CHANGED');
              return;
            }
            guardedInstaller(false);
          };
          guardActiveDestination();
          let previousSandboxPath; let newObservation;
          const saved=settings.update(current=>{
            /* Retained v2 wording: a preference change does not establish a destination change.
            if(!isDeepStrictEqual(current,state))throw new Error('DESTINATION_SELECTION_CHANGED_EXTERNALLY');
            */
            /* Retained v3 general error; destination changes keep their existing specific explanation.
            if(!isDeepStrictEqual(current,state))throw new Error('LOCAL_STATE_CHANGED');
            */
            if(!isDeepStrictEqual(current,state)){
              const selected=value=>JSON.stringify([value.mode,value.sandbox??null,value.modsRoot??null]);
              if(selected(current)!==selected(state))throw new Error('DESTINATION_SELECTION_CHANGED_EXTERNALLY');
              throw new Error('LOCAL_STATE_CHANGED');
            }
            const destination=value=>JSON.stringify([value.mode,value.sandbox??null,value.modsRoot??null]);
            if(destination(current)!==destination(state))throw new Error('DESTINATION_SELECTION_CHANGED_EXTERNALLY');
            guardActiveDestination();
            assertObservedDirectoryHistory();
            previousSandboxPath=typeof current.sandbox==='string'?current.sandbox:undefined;
            const tempRoot=path.resolve(os.tmpdir());
            const parentBefore=missingMetadataRootSnapshot(Installer,tempRoot);
            if(current.sandbox!==null&&!previousSandboxPath)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
            let previousRoot;
            if(previousSandboxPath){
              if(!path.isAbsolute(previousSandboxPath)||sandboxKey(path.dirname(previousSandboxPath))!==sandboxKey(tempRoot)||
                  !/^cs1-dev-manager-test-[A-Za-z0-9]+$/.test(path.basename(previousSandboxPath)))
                throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              previousRoot=missingMetadataRootSnapshot(Installer,previousSandboxPath);
              const observed=observedSandboxes.find(item=>item.key===sandboxKey(previousSandboxPath));
              if(sameRoot(previousRoot,parentBefore)||observed&&!sameRoot(previousRoot,observed.observation.root))
                throw new Error('DESTINATION_IDENTITY_CHANGED');
            }
            // Reject overlap with every saved or observed Mods root before creating a workspace.
            const containsPath=(parent,child)=>{
              const relative=path.relative(modsKey(parent),modsKey(child));
              return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
            };
            const overlaps=(left,right)=>containsPath(left,right)||containsPath(right,left);
            const knownMods=[];
            if(current.modsRoot!==null&&current.modsRoot!==undefined){
              if(typeof current.modsRoot!=='string'||!path.isAbsolute(current.modsRoot)||current.modsRoot.startsWith('\\\\')||/[\x00-\x1f]/.test(current.modsRoot))
                throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              knownMods.push({location:current.modsRoot});
            }
            for(const entry of observedModsDestinations)knownMods.push({location:entry.location,expected:entry.root});
            for(const entry of selectedModsRoots.filter(item=>!item.root)){
              modsPathForInspection=entry.location;
              throw new Error('TEST_WORKSPACE_SELECTION_UNCERTAIN');
            }
            for(const entry of unverifiedModsDestinations.filter(item=>!item.resolved)){
              if(!entry.root&&typeof entry.location==='string'){
                modsPathForInspection=entry.location;
                throw new Error('TEST_WORKSPACE_SELECTION_UNCERTAIN');
              }
              if(!entry.root)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              knownMods.push({location:entry.location,expected:entry.root});
            }
            for(const entry of selectedModsRoots){
              if(!entry.root){modsPathForInspection=entry.location;throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');}
              knownMods.push({location:entry.location,expected:entry.root});
            }
            const tempChain=[];
            for(let location=tempRoot;;location=path.dirname(location)){
              tempChain.push({location,identity:directoryOrVolumeSnapshot(Installer,location)});
              if(location===path.parse(location).root)break;
            }
            if(!tempChain.length||!sameRoot(tempChain[0].identity,parentBefore))throw new Error('DESTINATION_IDENTITY_CHANGED');
            const modsChains=[];
            const protectedMetadata=[];
            for(const known of knownMods){
              if(typeof known.location!=='string'||!path.isAbsolute(known.location))throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              modsPathForInspection=known.location;
              if(process.platform==='win32'&&path.parse(tempRoot).root.toLowerCase()!==path.parse(known.location).root.toLowerCase())
                throw new Error('TEST_WORKSPACE_CROSS_VOLUME_UNVERIFIABLE');
              if(overlaps(tempRoot,known.location))throw new Error('TEST_WORKSPACE_MODS_OVERLAP');
              const metadata=metadataForModsDirectory(known.location);
              if(overlaps(tempRoot,metadata))throw new Error('TEST_WORKSPACE_MODS_OVERLAP');
              const metadataIdentity=optionalDirectorySnapshot(Installer,metadata);
              if(metadataIdentity&&tempChain.some(entry=>sameRoot(entry.identity,metadataIdentity)))throw new Error('TEST_WORKSPACE_MODS_OVERLAP');
              protectedMetadata.push({location:metadata,identity:metadataIdentity,modsLocation:known.location});
              const chain=[];
              for(let location=path.resolve(known.location);;location=path.dirname(location)){
                chain.push({location,identity:directoryOrVolumeSnapshot(Installer,location)});
                if(location===path.parse(location).root)break;
              }
              if(!chain.length)throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              if(known.expected&&!sameRoot(known.expected,chain[0].identity))throw new Error('DESTINATION_IDENTITY_CHANGED');
              if(tempChain.some(entry=>sameRoot(entry.identity,chain[0].identity))||
                  chain.some(entry=>sameRoot(entry.identity,parentBefore))||previousRoot&&sameRoot(previousRoot,chain[0].identity))
                throw new Error('TEST_WORKSPACE_MODS_OVERLAP');
              modsChains.push(...chain.map(entry=>({...entry,modsLocation:known.location})));
            }
            modsPathForInspection=undefined;
            const recheckIsolation=()=>{
              for(const entry of tempChain)
                if(!sameRoot(entry.identity,directoryOrVolumeSnapshot(Installer,entry.location)))
                  throw new Error('DESTINATION_IDENTITY_CHANGED');
              for(const entry of modsChains){
                modsPathForInspection=entry.modsLocation;
                if(!sameRoot(entry.identity,directoryOrVolumeSnapshot(Installer,entry.location)))
                  throw new Error('DESTINATION_IDENTITY_CHANGED');
              }
              for(const entry of protectedMetadata){
                modsPathForInspection=entry.modsLocation;
                const identity=optionalDirectorySnapshot(Installer,entry.location);
                if(entry.identity?!sameRoot(entry.identity,identity):identity!==null)throw new Error('DESTINATION_IDENTITY_CHANGED');
              }
              modsPathForInspection=undefined;
            };
            verifyObservedDirectoryHistory();
            const created=createSandbox();
            if(typeof created==='string'&&path.isAbsolute(created)&&!/[\x00-\x1f]/.test(created)&&
                (!previousSandboxPath||path.resolve(created)!==path.resolve(previousSandboxPath)))unverifiedSandboxPath=created;
            if(typeof created!=='string'||!path.isAbsolute(created)||
                sandboxKey(path.dirname(created))!==sandboxKey(tempRoot)||
                !/^cs1-dev-manager-test-[A-Za-z0-9]+$/.test(path.basename(created))||
                previousSandboxPath&&sandboxKey(created)===sandboxKey(previousSandboxPath))
              throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
            unverifiedSandboxPath=created;
            recheckIsolation();
            const parentAfter=missingMetadataRootSnapshot(Installer,tempRoot);
            if(!sameRoot(parentBefore,parentAfter))throw new Error('DESTINATION_IDENTITY_CHANGED');
            const root=missingMetadataRootSnapshot(Installer,created);
            const knownRoots=[...observedSandboxes.map(item=>item.observation.root),destinationObservation?.root,missingRootObservation].filter(Boolean);
            if(previousRoot&&sameRoot(root,previousRoot))throw new Error('DESTINATION_IDENTITY_CHANGED');
            if(sameRoot(root,parentBefore)||knownRoots.some(known=>sameRoot(root,known)))throw new Error('DESTINATION_IDENTITY_CHANGED');
            const installer=new Installer(created,{expectedPresence:'absent',expectedRoot:root});
            newObservation=destinationSnapshot(installer);
            const verified=destinationSnapshot(Installer.inspectSandbox(created));
            if(!sameDestination(newObservation,verified)||!sameRoot(parentBefore,missingMetadataRootSnapshot(Installer,tempRoot)))
              throw new Error('DESTINATION_IDENTITY_CHANGED');
            retainedSandboxPath=created;unverifiedSandboxPath=undefined;
            // The old destination check can take time; revalidate the new path afterward.
            unverifiedSandboxPath=created;
            guardActiveDestination();
            if(previousRoot&&!sameRoot(previousRoot,missingMetadataRootSnapshot(Installer,previousSandboxPath)))
              throw new Error('DESTINATION_IDENTITY_CHANGED');
            recheckIsolation();
            const finalObservation=destinationSnapshot(Installer.inspectSandbox(created));
            if(!sameDestination(newObservation,finalObservation)||!sameRoot(parentBefore,missingMetadataRootSnapshot(Installer,tempRoot)))
              throw new Error('DESTINATION_IDENTITY_CHANGED');
            verifyObservedDirectoryHistory();
            unverifiedSandboxPath=undefined;
            rememberSandbox(created,newObservation);
            return {...current,mode:'sandbox',sandbox:created};
          },{requireExisting:true});
          destinationObservation=newObservation;missingRootObservation=undefined;
          state=saved.state;retainedSandboxPath=undefined;destinationUnavailable=false;service.sources.clear();
          result={rows:service.rows(),providers:sourceProviders,settingsWarning:saved.warning,settingsLockMayRemain:saved.lockMayRemain,
            settingsRecoveryCleared:!saved.warning&&!saved.lockMayRemain,...(previousSandboxPath?{previousSandboxPath}:{})};
        }
        else if (command.command === 'destination') {
          if (!command.confirmed || !['sandbox', 'game-mods'].includes(command.mode)) throw new Error('DESTINATION_CONFIRMATION_REQUIRED');
          if(command.mode==='sandbox'&&!state.sandbox)throw new Error('TEST_WORKSPACE_EXPLICIT_CREATION_REQUIRED');
          let confirmedInstaller; let confirmedObservation;
          let confirmedMissingRoot;
          let confirmedUnverifiedMods;
          if (command.mode === 'game-mods') {
            if (typeof command.path !== 'string' || !path.isAbsolute(command.path) || command.path.startsWith('\\\\') ||
              /[\x00-\x1f]/.test(command.path) || command.path === path.parse(command.path).root) throw new Error('INVALID_MODS_DIRECTORY');
            selectedModsPathInCommand=command.path;
            let selectionMetadataBefore; let priorModsDestination;
            // Retained metadata-only probe: try { selectionMetadataBefore = destinationSnapshot(Installer.inspectModsMetadataIdentity(command.path)); } catch {}
            /* Retained original preflight call; the tracked call below also records each observed root.
            selectionMetadataBefore = observeUnverifiedMods(Installer, command.path);
            */
            selectionMetadataBefore=observeUnverifiedMods(Installer,command.path,identity=>rememberSelectedModsRoot(command.path,{root:identity}));
            rememberSelectedModsRoot(command.path,selectionMetadataBefore);
            if(selectionMetadataBefore.presence==='unknown')rememberSelectedModsRoot(command.path,{root:null});
            try {
            // Retained prior declaration: const priorModsDestination = findObservedModsDestination(command.path);
            priorModsDestination = findObservedModsDestination(command.path);
            const unverified = findUnverifiedMods(command.path);
            if (unverified && !priorModsDestination) {
              if (!unverified.identity) throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
              const currentRoot = missingMetadataRootSnapshot(Installer, command.path);
              rememberSelectedModsRoot(command.path,{root:currentRoot});
              if (!sameRoot(unverified.identity.root, currentRoot)) throw new Error('DESTINATION_IDENTITY_CHANGED');
              confirmedInstaller = Installer.forModsDirectory(command.path, { confirmed: true, create: false, expectedPresence: 'existing' });
              if(confirmedInstaller)rememberSelectedModsRoot(command.path,{root:confirmedInstaller.rootIdentity});
              if (!confirmedInstaller || !sameDestination(unverified.identity, destinationSnapshot(confirmedInstaller)))
                throw new Error('DESTINATION_IDENTITY_CHANGED');
              confirmedUnverifiedMods = unverified;
            }
            // Read-only validation. No game-folder metadata is created until an explicit operation.
            // Retained prior validation call: Installer.forModsDirectory(command.path, { confirmed: true, create: false });
            /* Retained present-only re-selection candidate; not executed.
            if (priorModsDestination) {
              confirmedInstaller = Installer.forModsDirectory(command.path, { confirmed: true, create: false, expectedPresence: 'existing' });
              if (!confirmedInstaller || !sameDestination(priorModsDestination.observation, destinationSnapshot(confirmedInstaller)))
                throw new Error('DESTINATION_IDENTITY_CHANGED');
            }
            */
            if (priorModsDestination) {
              const currentRoot = missingMetadataRootSnapshot(Installer, command.path);
              rememberSelectedModsRoot(command.path,{root:currentRoot});
              if (!sameRoot(priorModsDestination.root, currentRoot)) throw new Error('DESTINATION_IDENTITY_CHANGED');
              confirmedInstaller = Installer.forModsDirectory(command.path, { confirmed: true, create: false,
                expectedPresence: priorModsDestination.observation ? 'existing' : 'absent' });
              if(confirmedInstaller)rememberSelectedModsRoot(command.path,{root:confirmedInstaller.rootIdentity});
              if (priorModsDestination.observation ? !confirmedInstaller ||
                  !sameDestination(priorModsDestination.observation, destinationSnapshot(confirmedInstaller)) : confirmedInstaller !== null)
                throw new Error('DESTINATION_IDENTITY_CHANGED');
            }
            // Retained original choice guard: if (!priorModsDestination)
            if (!priorModsDestination && !confirmedUnverifiedMods)
            confirmedInstaller = Installer.forModsDirectory(command.path, { confirmed: true, create: false });
            if(confirmedInstaller)rememberSelectedModsRoot(command.path,{root:confirmedInstaller.rootIdentity});
            const selectedObservation = destinationSnapshot(confirmedInstaller);
            const selectedRoot = selectedObservation?.root ?? missingMetadataRootSnapshot(Installer, command.path);
            rememberSelectedModsRoot(command.path,{root:selectedRoot});
            assertMetadataPreflight(selectionMetadataBefore, selectedObservation, selectedRoot);
            const selectionMetadataAfter=observeUnverifiedMods(Installer,command.path,identity=>rememberSelectedModsRoot(command.path,{root:identity}));
            rememberSelectedModsRoot(command.path,selectionMetadataAfter);
            if(selectionMetadataAfter.presence==='unknown'||!sameRoot(selectionMetadataAfter.root,selectedRoot)){
              rememberSelectedModsRoot(command.path,{root:null});
              throw new Error('DESTINATION_IDENTITY_CHANGED');
            }
            if (confirmedInstaller !== null) rememberModsDestination(command.path, destinationSnapshot(confirmedInstaller));
            if (confirmedInstaller === null) {
              confirmedMissingRoot = missingMetadataRootSnapshot(Installer, command.path);
              rememberSelectedModsRoot(command.path,{root:confirmedMissingRoot});
              if (!sameRoot(selectedRoot, confirmedMissingRoot)) throw new Error('DESTINATION_IDENTITY_CHANGED');
              rememberModsDestination(command.path, null, confirmedMissingRoot);
            }
            } catch (error) {
              const selectionOnFailure=observeUnverifiedMods(Installer,command.path,identity=>rememberSelectedModsRoot(command.path,{root:identity}));
              rememberSelectedModsRoot(command.path,selectionOnFailure);
              rememberSelectedModsRoot(command.path,{root:null});
              if (!priorModsDestination) rememberUnverifiedMods(command.path, selectionMetadataBefore);
              throw error;
            }
          }
          // Retained review candidate; deliberately not executed:
          // if (command.mode === 'sandbox' && state.sandbox) new Installer(state.sandbox);
          // Retained conservative review guard; deliberately not executed:
          // if (command.mode === 'sandbox' && destinationUnavailable && state.sandbox) throw new Error('DESTINATION_UNAVAILABLE');
          // Retained prior validation call: if (command.mode === 'sandbox' && state.sandbox) Installer.inspectSandbox(state.sandbox);
          // Retained prior sandbox probe: if (command.mode === 'sandbox' && state.sandbox) confirmedInstaller = Installer.inspectSandbox(state.sandbox);
          if (command.mode === 'sandbox' && state.sandbox) {
            const key = sandboxKey(state.sandbox);
            const known = observedSandboxes.some(entry => entry.key === key);
            if (!known && unverifiedSandboxes.has(key)) throw new Error('DESTINATION_IDENTITY_UNVERIFIABLE');
            // Retained prior inspection-only guard: try { confirmedInstaller = Installer.inspectSandbox(state.sandbox); }
            try {
              confirmedInstaller = Installer.inspectSandbox(state.sandbox);
              rememberSandbox(state.sandbox, destinationSnapshot(confirmedInstaller));
            }
            catch (error) { if (!known) markUnverifiedSandbox(state.sandbox); throw error; }
          }
          // Retained prior unguarded identity check: if (command.mode === 'sandbox' && state.sandbox) rememberSandbox(state.sandbox, destinationSnapshot(confirmedInstaller));
          const saved=settings.update(current=>{
            const destination=value=>JSON.stringify([value.mode,value.sandbox??null,value.modsRoot??null]);
            if(destination(current)!==destination(state))throw new Error('DESTINATION_SELECTION_CHANGED_EXTERNALLY');
            let sandbox = current.sandbox;
            if (command.mode === 'sandbox' && !sandbox) {
              sandbox = createSandbox();
              retainedSandboxPath = sandbox;
              // Retained prior initialization call: new Installer(sandbox);
              confirmedInstaller = new Installer(sandbox);
              rememberSandbox(sandbox, destinationSnapshot(confirmedInstaller));
            }
            confirmedObservation = destinationSnapshot(confirmedInstaller);
            // Retained prior root probe: if (command.mode === 'game-mods' && confirmedObservation === null)
            //   confirmedMissingRoot = missingMetadataRootSnapshot(Installer, path.resolve(command.path));
            if (command.mode === 'game-mods' && confirmedObservation === null) {
              const currentRoot = missingMetadataRootSnapshot(Installer, path.resolve(command.path));
              rememberSelectedModsRoot(command.path,{root:currentRoot});
              if (confirmedMissingRoot && !sameRoot(confirmedMissingRoot, currentRoot)) throw new Error('DESTINATION_IDENTITY_CHANGED');
              confirmedMissingRoot = currentRoot;
            }
            return {...current,mode:command.mode,
              sandbox,
              modsRoot:command.mode==='game-mods'?path.resolve(command.path):current.modsRoot};
          });
          if (confirmedUnverifiedMods) confirmedUnverifiedMods.resolved = true;
          missingRootObservation = confirmedMissingRoot;
          destinationObservation = confirmedObservation;
          state=saved.state;retainedSandboxPath=undefined;destinationUnavailable=false;service.sources.clear();result={rows:service.rows(),providers:sourceProviders,settingsWarning:saved.warning,settingsLockMayRemain:saved.lockMayRemain,settingsRecoveryCleared:!saved.warning&&!saved.lockMayRemain};
        } else throw new Error('UNKNOWN_COMMAND');
        send({ id: command.id, ok: true, result: { ...result, target: targetInfo(destinationUnavailable) } });
      } catch (error) {
        if(typeof selectedModsPathInCommand==='string'){
          const observedAfterFailure=observeUnverifiedMods(Installer,selectedModsPathInCommand,identity=>rememberSelectedModsRoot(selectedModsPathInCommand,{root:identity}));
          rememberSelectedModsRoot(selectedModsPathInCommand,observedAfterFailure);
          rememberSelectedModsRoot(selectedModsPathInCommand,{root:null});
        }
        const code = typeof error.message === 'string' && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'OPERATION_REFUSED_INSPECT_LOCAL_FILES';
        if(typeof previousSandboxPathForInspection==='string'||typeof modsPathForInspection==='string')
          send({id:command?.id??null,ok:false,error:code,result:{rows:service.rows(),target:targetInfo(destinationUnavailable),
            ...(typeof previousSandboxPathForInspection==='string'?{previousSandboxPathForInspection}:{}),...(typeof modsPathForInspection==='string'?{modsPathForInspection}:{}),
            ...(typeof unverifiedSandboxPath==='string'?{unverifiedSandboxPath}:typeof retainedSandboxPath==='string'?{retainedSandboxPath}:{})}});
        else
        if (typeof unverifiedSandboxPath === 'string')
          send({ id: command?.id ?? null, ok: false, error: code, result: { rows: service.rows(), target: targetInfo(destinationUnavailable), unverifiedSandboxPath } });
        else
        send({ id: command?.id ?? null, ok: false, error: code, result: { rows: service.rows(), target: targetInfo(destinationUnavailable), ...(typeof retainedSandboxPath === 'string' ? { retainedSandboxPath } : {}) } });
      }
    }).catch(() => send({ ok: false, error: 'BACKEND_UNAVAILABLE' }));
  });
}
export function startupFailureReply(error,current=state){
  const code=['LOCAL_STATE_RECOVERY_REQUIRED','LOCAL_STATE_BUSY'].includes(error?.message)?error.message:'LOCAL_STATE_UNAVAILABLE';
  return localizeReply({ok:false,error:code,...(code==='LOCAL_STATE_RECOVERY_REQUIRED'?{lockMayRemain:true,recoveryRequired:true}:{})},current);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startBackend().catch(error => { process.stdout.write(JSON.stringify(startupFailureReply(error)) + '\n'); process.exitCode = 1; });
}

/*
Retained pre-recovery implementation lines for review; not executed.
Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
function getInstaller(create) {
  return state.mode === 'sandbox' ? new IsolatedInstaller(state.sandbox) :
    IsolatedInstaller.forModsDirectory(state.modsRoot, { confirmed: true, create });
function targetInfo() {
export async function startBackend({settings=settingsStore}={}) {
  state = settings.load(); getInstaller(false);
  const send = value => {if(value.result?.settingsRecoveryCleared===true){startupWarning=undefined;startupLock=undefined;}if(value.result&&startupWarning)value={...value,result:{...value.result,settingsWarning:value.result.settingsWarning??startupWarning,settingsLockMayRemain:value.result.settingsLockMayRemain??startupLock}};process.stdout.write(JSON.stringify(localizeReply(value,state)) + '\n');};
  const service = new DesktopService({ request: pool.request.bind(pool), getInstaller, inspectPackage, assertGameClosed: gameClosed,
    targetReady: () => state.mode !== 'unconfigured',
  const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity }); let queue = Promise.resolve();
  input.on('line', line => {
            IsolatedInstaller.forModsDirectory(command.path, { confirmed: true, create: false });
          const saved=settings.update(current=>({...current,mode:command.mode,
            sandbox: command.mode === 'sandbox' && !current.sandbox ? fs.mkdtempSync(path.join(os.tmpdir(), 'cs1-dev-manager-test-')) : current.sandbox,
            modsRoot:command.mode==='game-mods'?path.resolve(command.path):current.modsRoot}));
          state=saved.state;service.sources.clear();result={rows:service.rows(),providers:sourceProviders,settingsWarning:saved.warning,settingsLockMayRemain:saved.lockMayRemain,settingsRecoveryCleared:!saved.warning&&!saved.lockMayRemain};
        send({ id: command.id, ok: true, result: { ...result, target: targetInfo() } });
        send({ id: command?.id ?? null, ok: false, error: code, result: { rows: service.rows(), target: targetInfo() } });
*/
