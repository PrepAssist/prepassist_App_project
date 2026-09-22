const fs = require('fs');
const path = require('path');

const files = [
  '/Users/praneeth/Desktop/prepassist/Mobile_App/screens/terms-and-conditions.tsx',
  '/Users/praneeth/Desktop/prepassist/Mobile_App/screens/privacy-policy.tsx',
  '/Users/praneeth/Desktop/prepassist/Mobile_App/screens/search-reels.tsx',
  '/Users/praneeth/Desktop/prepassist/Mobile_App/screens/reels-feed.tsx',
];

for (const filePath of files) {
  let content = fs.readFileSync(filePath, 'utf-8');

  if (!content.includes('Platform,')) {
      content = content.replace(/import\s+{([^}]*)}\s+from\s+['"]react-native['"];/, (match, p1) => {
          if (!p1.includes('Platform')) {
              return `import { Platform, ${p1.trim()} } from "react-native";`;
          }
          return match;
      });
  }

  // Replace TouchableOpacity/Pressable block
  // We'll use simple string replacement since we know the exact files

  if (filePath.includes('terms-and-conditions.tsx') || filePath.includes('privacy-policy.tsx')) {
    const target = '<TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: colors.card }]}>\n          <Feather name="chevron-left" size={24} color={colors.foreground} />\n        </TouchableOpacity>';
    const replacement = '{Platform.OS !== \'ios\' ? (\n        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: colors.card }]}>\n          <Feather name="chevron-left" size={24} color={colors.foreground} />\n        </TouchableOpacity>\n        ) : <View style={{ width: 44 }} />}';
    content = content.replace(target, replacement);
  }

  if (filePath.includes('search-reels.tsx')) {
    const target = '<Pressable \n            style={styles.backButton} \n            onPress={() => navigation.goBack()}\n          >\n            <Feather name="chevron-left" size={28} color="#000" />\n          </Pressable>';
    const replacement = '{Platform.OS !== \'ios\' && (\n          <Pressable \n            style={styles.backButton} \n            onPress={() => navigation.goBack()}\n          >\n            <Feather name="chevron-left" size={28} color="#000" />\n          </Pressable>\n          )}';
    content = content.replace(target, replacement);
  }

  if (filePath.includes('reels-feed.tsx')) {
    const target = '<Pressable style={styles.iconButton} onPress={onBack}>\n          <Feather name="chevron-left" size={28} color="#FFF" />\n        </Pressable>';
    const replacement = '{Platform.OS !== \'ios\' ? (\n        <Pressable style={styles.iconButton} onPress={onBack}>\n          <Feather name="chevron-left" size={28} color="#FFF" />\n        </Pressable>\n        ) : <View style={{ width: 44 }} />}';
    content = content.replace(target, replacement);
  }

  fs.writeFileSync(filePath, content);
  console.log('Updated ' + path.basename(filePath));
}
