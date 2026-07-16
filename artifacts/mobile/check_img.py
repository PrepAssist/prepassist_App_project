from PIL import Image

img = Image.open('assets/images/splash-small.png')
print("splash-small.png size:", img.size)
if img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info):
    bbox = img.getbbox()
    print("splash-small.png bbox (content area):", bbox)
else:
    print("splash-small.png no transparency")

img2 = Image.open('assets/images/brand-logo-new.png')
print("brand-logo-new.png size:", img2.size)
if img2.mode in ('RGBA', 'LA') or (img2.mode == 'P' and 'transparency' in img2.info):
    bbox2 = img2.getbbox()
    print("brand-logo-new.png bbox (content area):", bbox2)
else:
    print("brand-logo-new.png no transparency")
