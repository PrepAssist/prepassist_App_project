const fs = require('fs');
const path = require('path');

// 1. Patch react-navigation native-stack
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

// 2. Patch react-native-image-picker JS default options
const pickerTsFile = path.join(__dirname, 'node_modules/react-native-image-picker/src/platforms/native.ts');
if (fs.existsSync(pickerTsFile)) {
  let tsContent = fs.readFileSync(pickerTsFile, 'utf8');
  if (tsContent.includes("presentationStyle: 'pageSheet'")) {
    tsContent = tsContent.replace("presentationStyle: 'pageSheet'", "presentationStyle: 'fullScreen'");
    fs.writeFileSync(pickerTsFile, tsContent, 'utf8');
    console.log('[patch-native-stack] Successfully patched react-native-image-picker native.ts');
  }
}

// 3. Patch react-native-image-picker iOS Utils
const pickerMmFile = path.join(__dirname, 'node_modules/react-native-image-picker/ios/ImagePickerUtils.mm');
if (fs.existsSync(pickerMmFile)) {
  let mmContent = fs.readFileSync(pickerMmFile, 'utf8');
  const targetMmStr = 'picker.modalPresentationStyle = [RCTConvert UIModalPresentationStyle:options[@"presentationStyle"]];';
  const replacementMmStr = 'picker.modalPresentationStyle = UIModalPresentationFullScreen;';
  if (mmContent.includes(targetMmStr)) {
    mmContent = mmContent.replace(targetMmStr, replacementMmStr);
    fs.writeFileSync(pickerMmFile, mmContent, 'utf8');
    console.log('[patch-native-stack] Successfully patched react-native-image-picker ImagePickerUtils.mm');
  }
}

// 4. Patch react-native-image-picker iOS Manager showPickerViewController
const pickerManagerFile = path.join(__dirname, 'node_modules/react-native-image-picker/ios/ImagePickerManager.mm');
if (fs.existsSync(pickerManagerFile)) {
  let mgrContent = fs.readFileSync(pickerManagerFile, 'utf8');
  const targetMgrStr = '[root presentViewController:picker animated:YES completion:nil];';
  const replacementMgrStr = 'picker.modalPresentationStyle = UIModalPresentationFullScreen; picker.modalPresentationCapturesStatusBarAppearance = YES; [root presentViewController:picker animated:YES completion:nil];';
  if (mgrContent.includes(targetMgrStr)) {
    mgrContent = mgrContent.replace(targetMgrStr, replacementMgrStr);
    fs.writeFileSync(pickerManagerFile, mgrContent, 'utf8');
    console.log('[patch-native-stack] Successfully patched react-native-image-picker ImagePickerManager.mm');
  }
}

// 5. Patch react-native-screens Android CMake & build.gradle for 16KB page alignment
const screensCmakeFile = path.join(__dirname, 'node_modules/react-native-screens/android/CMakeLists.txt');
if (fs.existsSync(screensCmakeFile)) {
  let cmakeContent = fs.readFileSync(screensCmakeFile, 'utf8');
  if (!cmakeContent.includes('LINK_FLAGS "-Wl,-z,max-page-size=16384"')) {
    cmakeContent = cmakeContent.replace(
      'POSITION_INDEPENDENT_CODE ON',
      'POSITION_INDEPENDENT_CODE ON\n    LINK_FLAGS "-Wl,-z,max-page-size=16384"'
    );
    fs.writeFileSync(screensCmakeFile, cmakeContent, 'utf8');
    console.log('[patch-native-stack] Successfully patched react-native-screens CMakeLists.txt for 16KB');
  }
}

const screensGradleFile = path.join(__dirname, 'node_modules/react-native-screens/android/build.gradle');
if (fs.existsSync(screensGradleFile)) {
  let gradleContent = fs.readFileSync(screensGradleFile, 'utf8');
  if (!gradleContent.includes('-DCMAKE_SHARED_LINKER_FLAGS=-Wl,-z,max-page-size=16384')) {
    gradleContent = gradleContent.replace(
      '"-DRNS_NEW_ARCH_ENABLED=${IS_NEW_ARCHITECTURE_ENABLED}"',
      '"-DRNS_NEW_ARCH_ENABLED=${IS_NEW_ARCHITECTURE_ENABLED}",\n                        "-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON",\n                        "-DCMAKE_SHARED_LINKER_FLAGS=-Wl,-z,max-page-size=16384"'
    );
    fs.writeFileSync(screensGradleFile, gradleContent, 'utf8');
    console.log('[patch-native-stack] Successfully patched react-native-screens build.gradle for 16KB');
  }
}
