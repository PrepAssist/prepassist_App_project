const fs = require('fs');
const path = require('path');

const screensDir = '/Users/praneeth/Desktop/prepassist/Mobile_App/screens';

function processFile(filePath) {
    let content = fs.readFileSync(filePath, 'utf-8');
    let changed = false;

    // Check if file has arrow-left and navigation.goBack
    if (content.includes('arrow-left') && content.includes('navigation.goBack')) {
        
        // Ensure Platform is imported
        if (!content.includes('Platform,')) {
            content = content.replace(/import\s+{([^}]*)}\s+from\s+['"]react-native['"];/, (match, p1) => {
                if (!p1.includes('Platform')) {
                    return `import { Platform, ${p1.trim()} } from "react-native";`;
                }
                return match;
            });
        }

        // We want to conditionally render the TouchableOpacity that has arrow-left.
        // It's tricky to parse JSX with regex, so we'll look for:
        // <TouchableOpacity ... onPress={() => navigation.goBack()} ...
        // and add `{Platform.OS !== 'ios' && (` before it, and `)}` after it.
        
        // Let's use a simpler approach: finding the line with arrow-left, then going up to find the TouchableOpacity, and down to find the closing tag.
        
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes('name="arrow-left"') && (lines[i].includes('<Feather') || lines[i-1]?.includes('<Feather'))) {
                // Find the opening TouchableOpacity above it
                let openIdx = i;
                let foundGoBack = false;
                while (openIdx >= 0) {
                    if (lines[openIdx].includes('<TouchableOpacity') && lines[openIdx].includes('navigation.goBack')) {
                        foundGoBack = true;
                        break;
                    }
                    if (lines[openIdx].includes('</TouchableOpacity>')) {
                        // We went too far up
                        break;
                    }
                    if (lines[openIdx].includes('function') || lines[openIdx].includes('return')) {
                        break;
                    }
                    openIdx--;
                }

                if (foundGoBack) {
                    // Find closing TouchableOpacity
                    let closeIdx = i;
                    while (closeIdx < lines.length) {
                        if (lines[closeIdx].includes('</TouchableOpacity>')) {
                            break;
                        }
                        closeIdx++;
                    }
                    
                    if (closeIdx < lines.length && !lines[openIdx - 1].includes('Platform.OS')) {
                        // Get indentation
                        const indent = lines[openIdx].match(/^\s*/)[0];
                        lines.splice(closeIdx + 1, 0, `${indent})}`);
                        lines.splice(openIdx, 0, `${indent}{Platform.OS !== 'ios' && (`);
                        changed = true;
                        i += 2; // skip the added lines
                    }
                }
            }
        }
        
        if (changed) {
            fs.writeFileSync(filePath, lines.join('\n'));
            console.log(`Updated ${path.basename(filePath)}`);
        }
    }
}

function walkDir(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
            walkDir(fullPath);
        } else if (fullPath.endsWith('.tsx')) {
            processFile(fullPath);
        }
    }
}

walkDir(screensDir);
console.log('Done');
