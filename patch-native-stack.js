const fs = require('fs');
const path = require('path');

const targetFile = path.join(__dirname, 'node_modules/@react-navigation/native-stack/lib/module/views/NativeStackView.native.js');

if (fs.existsSync(targetFile)) {
  let content = fs.readFileSync(targetFile, 'utf8');
  const targetStr = "'usesNewAndroidHeaderHeightImplementation' in compatibilityFlags";
  const replacementStr = "Boolean(compatibilityFlags && typeof compatibilityFlags === 'object' && 'usesNewAndroidHeaderHeightImplementation' in compatibilityFlags)";

  if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(targetFile, content, 'utf8');
    console.log('[patch-native-stack] Successfully patched NativeStackView.native.js');
  }
}
