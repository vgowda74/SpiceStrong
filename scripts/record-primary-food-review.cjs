// Keep discovered ingredient-identity mismatches attached to draft evidence.
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../output/recipe-review-2026-12-01');
const now=new Date().toISOString();
const evidence=JSON.parse(fs.readFileSync(path.join(dir,'primary-food-identity-evidence.json'),'utf8'));
const notes={
 chicken:'A raw, skinless, boneless breast candidate exists. Preserve the raw weight and do not select seasoned branded chicken.',
 fish:'Choose an explicitly raw cod fillet record; exclude cod liver, battered fish and different species.',
 lamb:'First candidate has 14.4 g fat per 100 g and does not establish lean-only raw leg. Do not approve it for the specified lean mince.',
 goat:'An explicitly raw goat candidate exists. Confirm the specified lean ground-meat basis; exclude goat cheeses.',
 pork:'Confirm raw trimmed tenderloin, not a prepared tenderloin dish or another species.',
 beef:'Confirm raw trimmed sirloin strips. Exclude ground beef, veal and prepared teriyaki strips.',
 prawns:'First candidate is canned shrimp despite a raw-shrimp query. Reject it; an explicitly raw crustacean candidate is available for further verification.',
 eggs:'An explicitly whole raw fresh egg candidate exists. Use shell-free grams and keep egg-white nutrition separate.',
 paneer:'Generic result is 81 kcal and 10.4 g protein per 100 g; this does not establish the named high-protein paneer product. A complete manufacturer panel is still needed.',
 tofu:'First candidate is water-packed firm tofu, not an established match for the requested extra-firm product. Select a named product and use drained edible weight.',
 soy:'Confirm dry textured soy chunks before hydration, not prepared chili or a cooked soy weight.',
 beans:'Confirm boiled cooked lentils, drained, not dry or sprouted lentils. Edamame remains a separate ingredient.',
 milk:'First generic label does not establish nonfat Greek yogurt. Select a verified plain nonfat product.',
 whey:'Generic powder does not establish chocolate flavor or brand. Use a complete named manufacturer label; do not substitute chocolate confectionery.',
};
for(const row of evidence.rows){
 const file=path.join(dir,row.protein+'-nutrition.json'),report=JSON.parse(fs.readFileSync(file,'utf8'));
 report.primaryIngredientReview={checkedAt:now,sourceFile:'primary-food-identity-evidence.json',identityApproved:false,note:notes[row.protein]};
 report.publicationReady=false;
 fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
}
const statusFile=path.join(dir,'production-status.json'),status=JSON.parse(fs.readFileSync(statusFile,'utf8'));
Object.assign(status,{checkedAt:now,status:'14_drafts_retained_pending_verified_ingredient_selection_and_images',validatedCount:0,publishedThisRun:0,newDraftsThisRun:0,primaryFoodCandidatesResearched:evidence.rows.length,nutrition:'12 provisional ingredient-based totals remain unapproved; paneer and whey totals withheld. Primary ingredient candidates are now recorded for all 14 categories; mismatched preparation, fat level and branded identity must be resolved before recalculation.'});
fs.writeFileSync(statusFile,JSON.stringify(status,null,2)+'\n');
const historyFile=path.join(dir,'run-history.json'),history=JSON.parse(fs.readFileSync(historyFile,'utf8'));
history.push({checkedAt:now,automationRun:true,newDrafts:0,validated:0,published:0,liveCatalogRows:355,primaryFoodCandidatesResearched:evidence.rows.length,work:'Added resumable throttled Food Database identity research for 14 primary proteins. Documented raw-versus-canned shrimp mismatch, unspecified-fat lamb, firm-versus-extra-firm tofu, generic paneer and chocolate whey ambiguity. Rechecked live duplicate and quantity-tier gates; retained all 14 as drafts.',blockers:['Unverified complete ingredient identities and named product panels','Missing hero and cooking-step images','Semantic duplicate and final instruction/allergen review','Public image verification']});
fs.writeFileSync(historyFile,JSON.stringify(history,null,2)+'\n');
console.log(JSON.stringify({draftsRetained:14,primaryProteinsResearched:evidence.rows.length,newDrafts:0,validated:0,published:0,recordedRuns:history.length}));
