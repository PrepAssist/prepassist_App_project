import os
import re

def fix_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()
    
    original = content
    
    # 1. Fix expo-haptics imports robustly
    content = re.sub(r'import\s+\*\s+as\s+Haptics\s+from\s+[\'"]expo-haptics[\'"];?', 'import ReactNativeHapticFeedback from "react-native-haptic-feedback";\nconst Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };', content)

    # 2. Fix alert() -> Alert.alert() where Alert is not imported
    if 'alert(' in content and 'Alert.alert(' not in content:
        content = content.replace('alert(', 'Alert.alert(')
    if 'Alert.alert(' in content and 'import { Alert' not in content and 'import {Alert' not in content:
        content = re.sub(r'import\s+\{', 'import { Alert, ', content, count=1)
        
    # 3. Remove <Stack.Screen ... /> entirely from all files because React Navigation handles this in the Navigator, not the component
    content = re.sub(r'<Stack\.Screen[^>]*/>', '', content)
    content = re.sub(r'<Stack\.Screen[^>]*>.*?</Stack\.Screen>', '', content, flags=re.DOTALL)
    
    # 4. Remove any `<Stack>` wrappers just in case
    content = re.sub(r'<Stack[^>]*>', '<View style={{flex: 1}}>', content)
    content = re.sub(r'</Stack>', '</View>', content)
    
    # 5. Fix useLocalSearchParams missed
    if 'useLocalSearchParams' in content:
        if 'useRoute' not in content:
            content = content.replace("import React", "import React from 'react';\nimport { useRoute } from '@react-navigation/native';\n")
        content = re.sub(r'const\s+\{([^}]+)\}\s*=\s*useLocalSearchParams\(\);', r'const route = useRoute<any>();\n  const { \1 } = route.params || {};', content)
        content = re.sub(r'const\s+params\s*=\s*useLocalSearchParams\(\);', r'const route = useRoute<any>();\n  const params = route.params || {};', content)

    # 6. Fix `router` missed
    if 'router.replace' in content or 'router.push' in content or 'router.back' in content:
        if 'useNavigation' not in content:
            content = content.replace("import React", "import React from 'react';\nimport { useNavigation } from '@react-navigation/native';\n")
            content = re.sub(r'export default function (\w+)\([^)]*\)\s*\{', r'export default function \1() {\n  const navigation = useNavigation<any>();', content)
        content = content.replace('router.push', 'navigation.navigate')
        content = content.replace('router.replace', 'navigation.replace')
        content = content.replace('router.back', 'navigation.goBack')

    # 7. Fix useState/useRef missing in rag-notes
    if filepath.endswith('rag-notes.tsx'):
        if 'useState' not in content:
            content = content.replace("import React from 'react';", "import React, { useState, useRef } from 'react';")

    if content != original:
        with open(filepath, 'w') as f:
            f.write(content)

def main():
    root_dirs = ['screens', 'components', 'lib', 'hooks', 'contexts']
    for root_dir in root_dirs:
        if not os.path.exists(root_dir):
            continue
        for dirpath, _, filenames in os.walk(root_dir):
            for filename in filenames:
                if filename.endswith('.tsx') or filename.endswith('.ts') or filename.endswith('.js'):
                    filepath = os.path.join(dirpath, filename)
                    fix_file(filepath)
    print("Migration phase 4 script completed.")

if __name__ == '__main__':
    main()
