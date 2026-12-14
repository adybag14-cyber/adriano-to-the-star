import test from 'node:test';
import assert from 'node:assert/strict';
import {appendCommonsDeck,commonsDeck} from '../../scripts/stellar-commons.mjs';

const names=['members','groups','forum','followers'].map(x=>x+'.html');
const original='<html><header>Header</header><main id="main-content"><article>Original</article></main></html>';
test('community deck is static, has one active route and preserves original markup',()=>{
    for (const route of names) {
        const html=appendCommonsDeck(original,route);
        const deck=commonsDeck(route);
        const paths=[...deck.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
        assert.deepEqual(paths,names);
        assert.equal(deck.match(/aria-current="page"/g).length,1);
        assert.ok(deck.includes('href="'+route+'" aria-current="page"'));
        assert.match(deck,/not a sky chart/);
        assert.doesNotMatch(deck,/<(?:script|form|input)\b|\b(?:src|action)="|on\w+="/i);
        assert.equal(html.replace('\n'+deck+'\n',''),original);
    }
    assert.equal(appendCommonsDeck(original,'tracker.html'),original);
});
test('owners are checked and the visual layer cannot be injected twice',()=>{
    assert.throws(()=>appendCommonsDeck('<div>Missing main</div>','members.html'),/one main/);
    assert.throws(()=>appendCommonsDeck(appendCommonsDeck(original,'members.html'),'members.html'),/existing community/);
    assert.doesNotMatch(commonsDeck('members.html',{referenceOnly:true}),/belongs to this browser/);
});
