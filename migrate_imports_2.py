import os
import re

def migrate_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()
        
    original = content

    # Replace @expo/vector-icons
    # E.g., import { Ionicons, MaterialIcons } from '@expo/vector-icons';
    def replacer(match):
        icons = match.group(1).replace(' ', '').split(',')
        replacements = []
        for icon in icons:
            if icon:
                replacements.append(f"import {icon} from 'react-native-vector-icons/{icon}';")
        return '\n'.join(replacements)

    content = re.sub(r'import\s+\{([^}]+)\}\s+from\s+[\'"]@expo/vector-icons[\'"];', replacer, content)

    # Replace <Link> with basic Pressable wrapped navigation
    # This is a very rough regex for <Link href="/path">...</Link>
    # It replaces it with <Pressable onPress={() => navigation.navigate('/path')}>...</Pressable>
    # Note: Requires manual verification for complex Links.
    def link_replacer(match):
        href = match.group(1)
        inner = match.group(2)
        # Assuming `navigation` is available in scope
        return f"<Pressable onPress={{() => navigation.navigate('{href}')}}>{inner}</Pressable>"
    
    content = re.sub(r'<Link[^>]+href=[\'"]([^\'"]+)[\'"][^>]*>(.*?)</Link>', link_replacer, content, flags=re.DOTALL)

    # Remove expo-haptics for now (or replace with react-native-haptic-feedback)
    content = content.replace("import * as Haptics from 'expo-haptics';", "import ReactNativeHapticFeedback from 'react-native-haptic-feedback';\nconst Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger('impactLight') };")
    
    # Remove expo-constants for now
    content = content.replace("import Constants from 'expo-constants';", "const Constants = { expoConfig: { version: '1.0' } };")

    # Replace Image Picker APIs
    content = content.replace("launchImageLibraryAsync", "launchImageLibrary")
    
    # Check for Link import and remove it or replace with Pressable
    content = re.sub(r'import\s+\{[^}]*Link[^}]*\}\s+from\s+[\'"]expo-router[\'"];?', 'import { Pressable } from "react-native";', content)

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
                    migrate_file(filepath)
    print("Migration phase 2 script completed.")

if __name__ == '__main__':
    main()
