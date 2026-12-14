// This worker generates the lab's fictional source maps. The existing
// projection worker owns the live canvas and can keep responding to drags.
import { createGlobeField, paintGlobe } from './forge-maps.js';

let field, key;
function texture(bytes) {
    const {width,height}=field;
    const canvas = new OffscreenCanvas(width,height);
    canvas.getContext('2d').putImageData(new ImageData(bytes,width,height),0,0);
    return canvas.transferToImageBitmap();
}

self.onmessage = ({data:{params,width,generation}}) => {
    try {
        const source = [width, params.type, params.seed, params.scale].join(':');
        if (key !== source) {
            field = createGlobeField(params, width);
            key = source;
        }
        const {pixels,cloud} = paintGlobe(field,params);
        const surface = texture(pixels);
        const clouds = cloud && texture(cloud);
        self.postMessage({generation,surface,clouds},clouds ? [surface,clouds] : [surface]);
    } catch {
        self.postMessage({generation, failed:true});
    }
};
