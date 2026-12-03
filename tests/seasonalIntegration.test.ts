import { describe,expect,it } from 'vitest';
import { FurnitureCatalog } from '../src/data/catalog';
import { SNOWVIEW_INN } from '../src/content/furniture/snowview-inn';
import { SHEEP_NEW_YEAR } from '../src/content/furniture/sheep-new-year';
import { checkFurnitureDefinition } from '../src/model/furnitureSchema';

describe('seasonal furniture with Stage 3 catalog',()=>{
  it('validates all new built-ins with the Stage 3 schema',()=>{
    const invalid:string[]=[];
    for(const def of [...SNOWVIEW_INN,...SHEEP_NEW_YEAR]){
      const result=checkFurnitureDefinition(def);
      if(result.value?.id!==def.id)invalid.push(`${def.id}: ${JSON.stringify(result.issues)}`);
    }
    expect(invalid).toEqual([]);
  });
  it('keeps every new design protected from custom publication and archival',async()=>{
    const catalog=new FurnitureCatalog();
    for(const def of [...SNOWVIEW_INN,...SHEEP_NEW_YEAR]){
      expect(catalog.isBuiltIn(def.id),def.id).toBe(true);
      await expect(catalog.publish({...def,name:'overwrite attempt'})).rejects.toThrow('built-in id');
      await catalog.setArchived(def.id,true);
      expect(catalog.get(def.id)).toBe(def);
      expect(catalog.list()).toContain(def);
    }
    expect(catalog.custom()).toEqual([]);
  });
});
