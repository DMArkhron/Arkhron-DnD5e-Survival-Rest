import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {STATIONS} from "../scripts/scene.mjs";
import {LANGUAGES,translationKeys,translate,hasTranslation} from "../scripts/i18n.mjs";
test("seven locales cover every template key and declared label",()=>{
 assert.equal(Object.keys(LANGUAGES).length,7);
 for(const key of translationKeys)for(const language of Object.keys(LANGUAGES))assert.ok(hasTranslation(key,language),key+" "+language);
 const template=["rest","camp"].map(name=>readFileSync(new URL("../templates/"+name+".hbs",import.meta.url),"utf8")).join("\n");
 for(const station of Object.values(STATIONS))assert.ok(translationKeys.includes(station.label),station.label);
 const screen=readFileSync(new URL("../scripts/camp-screen.mjs",import.meta.url),"utf8");
 for(const [,key] of screen.matchAll(/\b(?:tr|sure)\("([^"]+)"\)/g))assert.ok(translationKeys.includes(key),key);
 const keys=[...template.matchAll(/\{\{asT "([^"]+)"/g)].map(m=>m[1]);
 assert.ok(keys.length>10);
 for(const key of keys)assert.ok(translationKeys.includes(key),key);
 assert.equal(translate("Água","it"),"Acqua");
});
