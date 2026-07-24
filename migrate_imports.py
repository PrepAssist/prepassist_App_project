import os
import re

def migrate_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()

    # Simple checks
    if 'expo-router' not in content and 'expo-' not in content:
        return

    # Replace useRouter
    content = content.replace("import { useRouter } from 'expo-router';", "import { useNavigation } from '@react-navigation/native';")
    content = content.replace('import { useRouter } from "expo-router";', "import { useNavigation } from '@react-navigation/native';")
    content = content.replace("const router = useRouter();", "const navigation = useNavigation<any>();")
    content = content.replace("router.push(", "navigation.navigate(")
    content = content.replace("router.back()", "navigation.goBack()")
    content = content.replace("router.replace(", "navigation.replace(")

    # Replace useLocalSearchParams
    if 'useLocalSearchParams' in content:
        content = re.sub(r'import \{[^}]*useLocalSearchParams[^}]*\} from [\'"]expo-router[\'"];', "import { useRoute, useNavigation } from '@react-navigation/native';", content)
        content = content.replace("const params = useLocalSearchParams();", "const route = useRoute<any>();\n  const params = route.params || {};")
        # In case they destructured directly: const { id } = useLocalSearchParams();
        content = re.sub(r'const\s+\{([^}]+)\}\s*=\s*useLocalSearchParams\(\);', r'const route = useRoute<any>();\n  const { \1 } = route.params || {};', content)

    # Some screens might import both useRouter and useLocalSearchParams in one line
    content = re.sub(r'import \{.*useRouter.*useLocalSearchParams.*\} from [\'"]expo-router[\'"];', "import { useNavigation, useRoute } from '@react-navigation/native';", content)
    content = re.sub(r'import \{.*useLocalSearchParams.*useRouter.*\} from [\'"]expo-router[\'"];', "import { useNavigation, useRoute } from '@react-navigation/native';", content)
    
    # Clean up any leftover expo-router imports if they are empty
    content = re.sub(r'import \{[ \t]*\} from [\'"]expo-router[\'"];\n?', '', content)

    # Replace expo-linear-gradient
    content = content.replace("'expo-linear-gradient'", "'react-native-linear-gradient'")
    content = content.replace('"expo-linear-gradient"', "'react-native-linear-gradient'")

    # Replace expo-blur
    content = content.replace("'expo-blur'", "'@react-native-community/blur'")
    content = content.replace('"expo-blur"', "'@react-native-community/blur'")

    # Replace expo-image-picker
    content = content.replace("'expo-image-picker'", "'react-native-image-picker'")
    content = content.replace('"expo-image-picker"', "'react-native-image-picker'")
    
    # Replace expo-clipboard
    content = content.replace("'expo-clipboard'", "'@react-native-clipboard/clipboard'")
    content = content.replace('"expo-clipboard"', "'@react-native-clipboard/clipboard'")

    # Replace expo-file-system
    content = content.replace("'expo-file-system/legacy'", "'react-native-fs'")
    content = content.replace('"expo-file-system/legacy"', "'react-native-fs'")
    content = content.replace("'expo-file-system'", "'react-native-fs'")
    content = content.replace('"expo-file-system"', "'react-native-fs'")

    with open(filepath, 'w') as f:
        f.write(content)

def main():
    root_dirs = ['screens', 'components', 'lib', 'hooks', 'contexts']
    for root_dir in root_dirs:
        for dirpath, _, filenames in os.walk(root_dir):
            for filename in filenames:
                if filename.endswith('.tsx') or filename.endswith('.ts') or filename.endswith('.js'):
                    filepath = os.path.join(dirpath, filename)
                    migrate_file(filepath)
    print("Migration script completed.")

if __name__ == '__main__':
    main()
