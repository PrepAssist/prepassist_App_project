const sizeOf = require('image-size');
const dimensions1 = sizeOf('assets/images/splash-small.png');
console.log('splash-small.png:', dimensions1.width, dimensions1.height);
const dimensions2 = sizeOf('assets/images/brand-logo-new.png');
console.log('brand-logo-new.png:', dimensions2.width, dimensions2.height);
