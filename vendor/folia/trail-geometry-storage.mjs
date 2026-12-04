// Numeric storage for frequently rebuilt trail geometry. Resetting logical length
// retains the backing slots; coordinates and triangulation stay unchanged.
export class RetainedNumberList {
 constructor(values=[]){this._length=0;this.pushFrom(values);}
 get length(){return this._length;}
 set length(value){if(value!==0)throw new RangeError('Only a full geometry reset is supported');this._length=0;}
 push(){for(let i=0;i<arguments.length;i++)this[this._length++]=arguments[i];return this._length;}
 pushFrom(values){for(let i=0;i<values.length;i++)this[this._length++]=values[i];}
}
// This adapter is confined to our dynamic, stroke-only trail context in Pixi 8.
// UV arrays retain normal Array semantics because Pixi writes them by index.
export function reuseTrailGeometry(context){
 const gpu=context?._gpuData;if(!gpu)return;
 for(const key in gpu){const data=gpu[key]?.geometryData;if(!data)continue;
  if(Array.isArray(data.vertices))data.vertices=new RetainedNumberList(data.vertices);
  if(Array.isArray(data.indices))data.indices=new RetainedNumberList(data.indices);
 }
}
