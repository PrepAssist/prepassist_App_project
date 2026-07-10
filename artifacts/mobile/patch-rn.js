const fs = require('fs');
const path = require('path');

function patchFile(filePath) {
  if (fs.existsSync(filePath)) {
    let content = fs.readFileSync(filePath, 'utf8');
    const originalContent = content;
    content = content.replace(/#x/g, '_x');
    content = content.replace(/#y/g, '_y');
    content = content.replace(/#width/g, '_width');
    content = content.replace(/#height/g, '_height');
    if (content !== originalContent) {
      fs.writeFileSync(filePath, content, 'utf8');
      console.log('Patched: ' + filePath);
    }
  }
}

try {
  // Find react-native in node_modules
  const rnDir = path.resolve(__dirname, 'node_modules', 'react-native');
  const domRectRO = path.join(rnDir, 'src', 'private', 'webapis', 'geometry', 'DOMRectReadOnly.js');
  const domRect = path.join(rnDir, 'src', 'private', 'webapis', 'geometry', 'DOMRect.js');

  patchFile(domRectRO);
  patchFile(domRect);
} catch (e) {
  console.error('Failed to patch react-native geometry files:', e);
}

try {
  const iapPodspecPath = path.resolve(__dirname, 'node_modules', 'react-native-iap', 'RNIap.podspec');
  if (fs.existsSync(iapPodspecPath)) {
    let content = fs.readFileSync(iapPodspecPath, 'utf8');
    const originalContent = content;
    
    // Comment out RCT-Folly and other dependencies that fail in newer React Native New Arch configurations
    content = content.replace(/s\.dependency\s+"RCT-Folly"/g, '# s.dependency "RCT-Folly"');
    content = content.replace(/s\.dependency\s+"RCTRequired"/g, '# s.dependency "RCTRequired"');
    content = content.replace(/s\.dependency\s+"RCTTypeSafety"/g, '# s.dependency "RCTTypeSafety"');
    content = content.replace(/s\.dependency\s+"ReactCommon\/turbomodule\/core"/g, '# s.dependency "ReactCommon/turbomodule/core"');
    
    if (content !== originalContent) {
      fs.writeFileSync(iapPodspecPath, content, 'utf8');
      console.log('Patched: react-native-iap podspec RCT-Folly dependencies');
    }
  }
} catch (e) {
  console.error('Failed to patch react-native-iap podspec:', e);
}

try {
  const iapModulePath = path.resolve(__dirname, 'node_modules', 'react-native-iap', 'android', 'src', 'play', 'java', 'com', 'dooboolab', 'rniap', 'RNIapModule.kt');
  if (fs.existsSync(iapModulePath)) {
    let content = fs.readFileSync(iapModulePath, 'utf8');
    const originalContent = content;
    
    // Kotlin 2.0 + RN 0.76 synthetic properties fix
    content = content.replace(/val activity = currentActivity/g, 'val activity = getCurrentActivity()');
    
    if (content !== originalContent) {
      fs.writeFileSync(iapModulePath, content, 'utf8');
      console.log('Patched: RNIapModule.kt currentActivity -> getCurrentActivity()');
    }
  }
} catch (e) {
  console.error('Failed to patch RNIapModule.kt:', e);
}
