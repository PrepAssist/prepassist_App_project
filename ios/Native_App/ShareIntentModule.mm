#import "ShareIntentModule.h"
#import <React/RCTUtils.h>

static NSString *const kAppGroupId = @"group.com.prepassist.mobile";
static NSString *const kSharedDataKey = @"PREPASSIST_SHARED_INTENT_DATA";
static ShareIntentModule *sharedInstance = nil;

@implementation ShareIntentModule {
  bool hasListeners;
}

RCT_EXPORT_MODULE();

- (instancetype)init {
  if (self = [super init]) {
    sharedInstance = self;
  }
  return self;
}

+ (BOOL)requiresMainQueueSetup {
  return YES;
}

- (NSArray<NSString *> *)supportedEvents {
  return @[@"onShareIntentReceived"];
}

- (void)startObserving {
  hasListeners = YES;
}

- (void)stopObserving {
  hasListeners = NO;
}

+ (void)saveSharedPayload:(NSDictionary *)payload {
  if (!payload) return;
  NSUserDefaults *groupDefaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupId];
  if (groupDefaults) {
    [groupDefaults setObject:payload forKey:kSharedDataKey];
    [groupDefaults synchronize];
  }
  [[NSUserDefaults standardUserDefaults] setObject:payload forKey:kSharedDataKey];
  [[NSUserDefaults standardUserDefaults] synchronize];
  
  if (sharedInstance && sharedInstance->hasListeners) {
    [sharedInstance sendEventWithName:@"onShareIntentReceived" body:payload];
  }
}

+ (void)handleIncomingURL:(NSURL *)url {
  if (!url) return;
  
  if ([url isFileURL]) {
    BOOL isSecurityScoped = NO;
    if ([url respondsToSelector:@selector(startAccessingSecurityScopedResource)]) {
      isSecurityScoped = [url startAccessingSecurityScopedResource];
    }
    
    NSString *fileName = [url lastPathComponent] ?: @"Shared_File";
    NSString *ext = [[url pathExtension] lowercaseString];
    
    NSString *mimeType = @"application/octet-stream";
    NSString *type = @"document";
    
    if ([ext isEqualToString:@"pdf"]) {
      mimeType = @"application/pdf";
      type = @"document";
    } else if ([ext isEqualToString:@"jpg"] || [ext isEqualToString:@"jpeg"]) {
      mimeType = @"image/jpeg";
      type = @"image";
    } else if ([ext isEqualToString:@"png"]) {
      mimeType = @"image/png";
      type = @"image";
    } else if ([ext isEqualToString:@"heic"]) {
      mimeType = @"image/heic";
      type = @"image";
    } else if ([ext isEqualToString:@"webp"]) {
      mimeType = @"image/webp";
      type = @"image";
    } else if ([ext isEqualToString:@"txt"]) {
      mimeType = @"text/plain";
      type = @"document";
    } else if ([ext isEqualToString:@"docx"] || [ext isEqualToString:@"doc"]) {
      mimeType = @"application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      type = @"document";
    }

    // Copy to sandbox NSTemporaryDirectory so React Native FS has guaranteed read access
    NSString *tempDir = NSTemporaryDirectory();
    NSString *cleanName = [NSString stringWithFormat:@"inbox_%ld_%@", (long)[[NSDate date] timeIntervalSince1970], fileName];
    NSString *destPath = [tempDir stringByAppendingPathComponent:cleanName];
    
    [[NSFileManager defaultManager] removeItemAtPath:destPath error:nil];
    NSError *copyError = nil;
    BOOL copied = [[NSFileManager defaultManager] copyItemAtPath:[url path] toPath:destPath error:&copyError];
    
    if (isSecurityScoped) {
      [url stopAccessingSecurityScopedResource];
    }
    
    NSString *finalPath = copied ? destPath : [url path];
    NSURL *finalUrl = [NSURL fileURLWithPath:finalPath];
    
    NSDictionary *attrs = [[NSFileManager defaultManager] attributesOfItemAtPath:finalPath error:nil];
    NSNumber *fileSize = attrs ? attrs[NSFileSize] : @0;
    
    NSDictionary *fileObj = @{
      @"uri": [finalUrl absoluteString],
      @"name": fileName ?: @"Shared File",
      @"mimeType": mimeType,
      @"size": fileSize ?: @0
    };
    
    NSDictionary *payload = @{
      @"type": type,
      @"files": @[fileObj]
    };
    
    [self saveSharedPayload:payload];
  } else if ([url.scheme isEqualToString:@"prepassist"]) {
    NSURLComponents *components = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
    if ([components.host isEqualToString:@"share"] || [url.absoluteString containsString:@"share"]) {
      NSMutableDictionary *payload = [NSMutableDictionary dictionary];
      NSString *fileUri = nil;
      NSString *fileName = nil;
      NSString *fileMime = @"application/octet-stream";
      NSNumber *fileSize = @0;
      NSString *rawUrl = nil;

      for (NSURLQueryItem *item in components.queryItems) {
        if ([item.name isEqualToString:@"url"]) {
          rawUrl = item.value;
        } else if ([item.name isEqualToString:@"text"]) {
          payload[@"text"] = item.value;
          if (!payload[@"type"]) payload[@"type"] = @"text";
        } else if ([item.name isEqualToString:@"type"]) {
          payload[@"type"] = item.value;
        } else if ([item.name isEqualToString:@"subject"]) {
          payload[@"subject"] = item.value;
        } else if ([item.name isEqualToString:@"fileUri"]) {
          fileUri = item.value;
        } else if ([item.name isEqualToString:@"fileName"]) {
          fileName = item.value;
        } else if ([item.name isEqualToString:@"mimeType"]) {
          fileMime = item.value;
        } else if ([item.name isEqualToString:@"size"]) {
          fileSize = @([item.value doubleValue]);
        }
      }

      if (rawUrl) {
        if ([rawUrl hasPrefix:@"file://"]) {
          fileUri = rawUrl;
          if (!fileName) fileName = [rawUrl lastPathComponent];
        } else {
          payload[@"url"] = rawUrl;
          payload[@"type"] = @"link";
        }
      }

      if (fileUri) {
        NSString *ext = [[fileUri pathExtension] lowercaseString];
        BOOL isImg = [fileMime hasPrefix:@"image/"] || [ext isEqualToString:@"jpg"] || [ext isEqualToString:@"jpeg"] || [ext isEqualToString:@"png"] || [ext isEqualToString:@"heic"] || [ext isEqualToString:@"webp"];
        
        // Ensure the file is safely accessible in the app's local sandbox
        NSString *cleanUri = fileUri;
        NSURL *sourceUrl = [NSURL URLWithString:fileUri];
        if (sourceUrl && [sourceUrl isFileURL]) {
          NSString *sourcePath = [sourceUrl path];
          if ([[NSFileManager defaultManager] fileExistsAtPath:sourcePath]) {
            NSString *tempDir = NSTemporaryDirectory();
            NSString *cleanName = [NSString stringWithFormat:@"inbox_open_%ld_%@", (long)[[NSDate date] timeIntervalSince1970], fileName ?: [sourcePath lastPathComponent]];
            NSString *destPath = [tempDir stringByAppendingPathComponent:cleanName];
            [[NSFileManager defaultManager] removeItemAtPath:destPath error:nil];
            if ([[NSFileManager defaultManager] copyItemAtPath:sourcePath toPath:destPath error:nil]) {
              cleanUri = [[NSURL fileURLWithPath:destPath] absoluteString];
            }
          }
        }

        payload[@"files"] = @[@{
          @"uri": cleanUri,
          @"name": fileName ?: @"Shared File",
          @"mimeType": fileMime,
          @"size": fileSize
        }];
        payload[@"type"] = isImg ? @"image" : @"document";
      }

      BOOL hasContent = (payload[@"url"] != nil) || (payload[@"text"] != nil) || (payload[@"files"] != nil);
      if (hasContent) {
        [self saveSharedPayload:payload];
      }
    }
  }
}

+ (void)handleAppGroupShare {
  if (sharedInstance) {
    NSDictionary *payload = [sharedInstance readSharedPayload];
    if (payload) {
      if (sharedInstance->hasListeners) {
        [sharedInstance sendEventWithName:@"onShareIntentReceived" body:payload];
      }
    }
  }
}

- (NSDictionary *)readSharedPayload {
  NSUserDefaults *groupDefaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupId];
  NSDictionary *data = [groupDefaults dictionaryForKey:kSharedDataKey];
  if (!data) {
    data = [[NSUserDefaults standardUserDefaults] dictionaryForKey:kSharedDataKey];
  }
  if (!data) return nil;

  // Ensure any shared file is copied into the host app's sandbox NSTemporaryDirectory
  NSArray *files = data[@"files"];
  if (files && [files isKindOfClass:[NSArray class]] && files.count > 0) {
    NSMutableArray *sanitizedFiles = [NSMutableArray array];
    BOOL modified = NO;
    for (NSDictionary *file in files) {
      NSString *uri = file[@"uri"];
      if (uri && [uri hasPrefix:@"file://"]) {
        NSURL *fileUrl = [NSURL URLWithString:uri];
        NSString *filePath = [fileUrl path];
        if (filePath && [[NSFileManager defaultManager] fileExistsAtPath:filePath]) {
          NSString *tempDir = NSTemporaryDirectory();
          if (![filePath hasPrefix:tempDir]) {
            NSString *cleanName = [NSString stringWithFormat:@"inbox_cold_%ld_%@", (long)[[NSDate date] timeIntervalSince1970], file[@"name"] ?: [filePath lastPathComponent]];
            NSString *destPath = [tempDir stringByAppendingPathComponent:cleanName];
            [[NSFileManager defaultManager] removeItemAtPath:destPath error:nil];
            if ([[NSFileManager defaultManager] copyItemAtPath:filePath toPath:destPath error:nil]) {
              NSMutableDictionary *copyFile = [file mutableCopy];
              copyFile[@"uri"] = [[NSURL fileURLWithPath:destPath] absoluteString];
              [sanitizedFiles addObject:copyFile];
              modified = YES;
              continue;
            }
          }
        }
      }
      [sanitizedFiles addObject:file];
    }
    if (modified) {
      NSMutableDictionary *mutableData = [data mutableCopy];
      mutableData[@"files"] = sanitizedFiles;
      return mutableData;
    }
  }
  return data;
}

- (void)clearShareIntentInternal {
  NSUserDefaults *groupDefaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupId];
  if (groupDefaults) {
    [groupDefaults removeObjectForKey:kSharedDataKey];
    [groupDefaults synchronize];
  }
  [[NSUserDefaults standardUserDefaults] removeObjectForKey:kSharedDataKey];
  [[NSUserDefaults standardUserDefaults] synchronize];
}

RCT_EXPORT_METHOD(getInitialShareIntent:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    NSDictionary *data = [self readSharedPayload];
    if (data) {
      [self clearShareIntentInternal];
      resolve(data);
      return;
    }
    resolve([NSNull null]);
  } @catch (NSException *exception) {
    reject(@"SHARE_INTENT_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(clearShareIntent)
{
  [self clearShareIntentInternal];
}

@end
