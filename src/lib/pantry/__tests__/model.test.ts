import { describe, expect, it } from 'vitest';
import { dedupePantry, missingIngredients, type PantryItem } from '../model';
const row=(id:string,name:string,quantity:string):PantryItem=>({id,name,quantity,place:'pantry',updatedAt:1});
describe('pantry helpers',()=>{
 it('deduplicates names case-insensitively while preserving quantities',()=>{
  expect(dedupePantry([row('1','Rice','1 kg'),row('2',' rice ','2 cups')])).toMatchObject([{name:'Rice',quantity:'1 kg + 2 cups'}]);
 });
 it('finds only ingredients absent from inventory',()=>{
  expect(missingIngredients(['Egg','Rice','Milk'],['rice',' egg '])).toEqual(['Milk']);
 });
});
