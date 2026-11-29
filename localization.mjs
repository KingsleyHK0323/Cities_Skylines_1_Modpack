// Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
import fs from 'node:fs';
import {presentationPreferences} from './preferences.mjs';
export const translationCatalog=JSON.parse(fs.readFileSync(new URL('./translations.json',import.meta.url),'utf8'));
export function translate(language,key,...args){
  key=key??'';
  const template=translationCatalog.languages[language]?.[key]??translationCatalog.languages.en[key]??key;
  return template.replace(/\{([0-9]+)\}/g,(_,index)=>String(args[Number(index)]??`{${index}}`));
}
export function localizeReason(language,reason=''){
  if(!reason)return {text:'',diagnostic:''};
  if(Object.hasOwn(translationCatalog.languages.en,reason))return {text:translate(language,reason),diagnostic:''};
  let key='Source verification is unavailable. See technical details.';
  if(reason.startsWith('Same source/run:'))key='Only a later attempt of the same build can be an update.';
  else if(/queued|request budget|rate limit/i.test(reason))key='Verification is queued fairly. Wait for request allowance or the next check.';
  else if(/stale|expired/i.test(reason))key='Observation expired. Check GitHub again before installing.';
  else if(/unknown.*local files|changed.*local files|files require inspection|unsafe local files/i.test(reason))key='Unknown or changed local files are preserved. Inspect them before retrying.';
  else if(/not confirmed newer|unknown, older|older.*build|different.*not.*new|has not advanced|not auto-selected|not established/i.test(reason))key='A different build is not confirmed newer. No automatic update is offered.';
  else if(['A later publication with a later build of the same source is available.','A later publication with verified forward source ancestry is available.'].includes(reason))key='A forward update is verified. Installation will verify it again.';
  else if(['A pinned artifact manifest exists. Successful source run and update order still require verification before installation.','Pinned artifact manifest and successful source run match. File hashes and assembly identities are checked before installation.','Bundle checksums and module provenance match. Source run and actual assembly bytes are verified before installation.','Published metadata checked; actual DLL bytes and assembly identity are checked before changes.','A published candidate exists. Branch, build, assets and actual assembly bytes must be verified before installation.'].includes(reason))key='Candidate found. Full source and file verification is required before installation.';
  return {text:translate(language,key),diagnostic:key==='Source verification is unavailable. See technical details.'?reason:''};
}
const errors={
  CLOSE_GAME_BEFORE_CHANGING_FILES:'Close the game before changing module files.',SELECT_A_MODS_DESTINATION_FIRST:'Choose a Mods destination first.',
  SOURCE_UNAVAILABLE:'The selected source cannot be verified.',INSTALLATION_STATE_CHANGED:'The installation state changed. Check again.',
  ARTIFACT_IDENTITY_UNVERIFIED:'The installed build identity cannot be verified against the artifact manifest. Automatic update is unavailable.',
  DESTINATION_UNAVAILABLE:'The saved destination is unavailable or unsafe. Choose another destination before file operations.',
  DESTINATION_SELECTION_CHANGED_EXTERNALLY:'The destination changed in another App. Your selection was not saved. Reconfirm the destination or restart.',
  ASSEMBLY_IDENTITY_UNVERIFIED:'The package or assembly identity could not be verified.',ARTIFACT_FILE_UNVERIFIED:'The package or assembly identity could not be verified.',
  API_BUDGET_QUEUED_TRY_A_SMALLER_BATCH_AFTER_RETRY:'Request budget exhausted. Wait for retry or select fewer modules.',
  INVALID_PRESENTATION_PREFERENCES:'Settings could not be saved. Existing data is preserved for inspection.',EXISTING_PREFERENCES_REQUIRE_INSPECTION:'Settings could not be saved. Existing data is preserved for inspection.',
  LOCAL_STATE_UNAVAILABLE:'Settings could not be saved. Existing data is preserved for inspection.',LOCAL_STATE_UNSAFE:'Settings could not be saved. Existing data is preserved for inspection.',
  LOCAL_STATE_INVALID:'Settings could not be saved. Existing data is preserved for inspection.',LOCAL_STATE_OVERSIZED:'Settings exceed the safe size limit. Existing settings were not replaced.',LOCAL_STATE_BUSY:'Another App instance is saving settings. Retry after it finishes.',
  LOCAL_STATE_RECOVERY_REQUIRED:'Settings were not saved. A recovery lock may remain. Inspect it before retrying; no lock was automatically removed.',DESTINATION_CHANGED_EXTERNALLY:'The destination changed in another App. Preferences were not saved. Reconfirm the destination or restart.',
  PREFERENCES_SAVE_FAILED:'Settings could not be saved. Existing data is preserved for inspection.',INVALID_MODS_DIRECTORY:'The selected Mods folder is invalid or unsafe.',
  OPERATION_ALREADY_RUNNING:'Another operation is already running.',INVALID_SELECTION:'The selected operation or modules are unavailable.',UNAVAILABLE_SELECTION:'The selected operation or modules are unavailable.',
  PUBLISHED_BUILD_IS_NOT_CONFIRMED_NEWER:'A different build is not confirmed newer. No automatic update is offered.'
};
// Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
errors.LOCAL_STATE_CHANGED='Saved settings are missing or changed. Review them and restart before retrying.';
// The missing-file path may create defaults on restart; preserve the earlier wording above for review.
errors.LOCAL_STATE_CHANGED='Saved settings are missing or changed. Inspect current settings and backups before restarting; a missing file may be recreated with defaults.';
errors.TEST_WORKSPACE_MODS_OVERLAP='The test workspace and a saved Mods destination overlap or cannot be safely distinguished. Inspect the saved destination before retrying.';
errors.TEST_WORKSPACE_SELECTION_UNCERTAIN='A previously selected Mods destination remains unverified in this App session. Inspect it and current settings or backups before restarting; missing settings may be recreated with defaults.';
errors.TEST_WORKSPACE_EXPLICIT_CREATION_REQUIRED='No saved test workspace is available. Choose Create new test workspace and confirm the change.';
errors.TEST_WORKSPACE_CROSS_VOLUME_UNVERIFIABLE='The test workspace and a selected Mods destination use different volume roots. Isolation cannot be verified; inspect the paths before retrying.';
export function localizeProgress(language,text){
  const downloading=/^Downloading (.+): (.+)$/.exec(text);if(downloading)return translate(language,'Downloading {0}: {1}',downloading[1],downloading[2]);
  for(const [prefix,key] of [['install: ','Installing {0}'],['update: ','Updating {0}'],['uninstall: ','Removing {0}'],['Checking ','Checking {0}']])
    if(text.startsWith(prefix)&&!text.includes('published'))return translate(language,key,text.slice(prefix.length));
  return translate(language,'Source check in progress');
}
export function localizeReply(message,state){
  const {language}=presentationPreferences(state);const copy={...message};
  if(copy.event==='progress')copy.textLocalized=localizeProgress(language,copy.text);
  if(copy.error)copy.errorText=translate(language,errors[copy.error]??'Operation could not finish. Review details before retrying.');
  if(copy.error && typeof copy.result?.retainedSandboxPath==='string') copy.errorText += ' ' + translate(language,'A new test workspace was retained at {0}. Check saved settings before retrying.',copy.result.retainedSandboxPath);
  // Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
  if(copy.error && typeof copy.result?.unverifiedSandboxPath==='string') copy.errorText += ' ' + translate(language,'A test-workspace path may remain at {0}. Inspect it and saved settings before retrying.',copy.result.unverifiedSandboxPath);
  if(copy.error && typeof copy.result?.previousSandboxPathForInspection==='string') copy.errorText += ' ' + translate(language,'The last observed test-workspace path was: {0}. Inspect it or choose another verified destination.',copy.result.previousSandboxPathForInspection);
  if(copy.error && typeof copy.result?.modsPathForInspection==='string') copy.errorText += ' ' + translate(language,'The last observed Mods destination was: {0}. Inspect it before retrying.',copy.result.modsPathForInspection);
  if(copy.result){
    copy.result={...copy.result,preferences:presentationPreferences(state)};
    if(copy.result.settingsWarning)copy.result.settingsWarningText=translate(language,copy.result.settingsLockMayRemain?'Settings were saved, but a recovery lock may remain. Inspect it before retrying; no automatic lock removal is performed.':'Settings were saved, but recovery data needs inspection before the next save.');
    if(copy.result.rows)copy.result.rows=copy.result.rows.map(row=>{const reason=localizeReason(language,row.reason);return {...row,reasonText:reason.text,reasonDiagnostic:reason.diagnostic,configurationText:translate(language,row.configuration),developmentText:translate(language,row.development)};});
    if(copy.result.target){const target=copy.result.target;copy.result.target={...target,scopeText:target.unavailable===true?translate(language,'The saved destination is unavailable or unsafe. Choose another destination before file operations.'):target.mode==='unconfigured'?translate(language,'Choose your existing game Mods folder in Destination to enable file operations. The test workspace is optional.'):target.mode==='sandbox'?translate(language,'Test workspace only. These files are not loaded by the game.'):translate(language,'Only owned module folders are managed. Retained backups: {0}',target.backupPath??'')};}
    if(copy.result.target?.mode==='sandbox'&&copy.result.target.unavailable!==true){const key='Test workspace for development testing. Game loading has not been verified.';copy.result.target={...copy.result.target,scope:key,scopeText:translate(language,key)};}
    // Signature: OpenAI-Codex_dev_manager_development
    if(copy.result.results)copy.result.results=copy.result.results.map(result=>{const reason=localizeReason(language,result.reason);return {...result,statusText:translate(language,({committed:'Completed',current:'Already current','committed-with-warning':'Completed; inspection required',failed:'Failed; files preserved where possible','not-attempted':'Not attempted'})[result.status]??'Operation could not finish. Review details before retrying.'),reasonText:reason.text,reasonDiagnostic:reason.diagnostic};});
  }
  return copy;
}

/*
Retained pre-recovery implementation lines for review; not executed.
Signature: OpenAI-Codex_Cities_Skylines_1_Modpack_Dev_Manager
    if(copy.result.target){const target=copy.result.target;copy.result.target={...target,scopeText:target.mode==='unconfigured'?translate(language,'Choose your existing game Mods folder in Destination to enable file operations. The test workspace is optional.'):target.mode==='sandbox'?translate(language,'Test workspace only. These files are not loaded by the game.'):translate(language,'Only owned module folders are managed. Retained backups: {0}',target.backupPath??'')};}
*/
