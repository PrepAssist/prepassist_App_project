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
  
  [self handleAppGroupShare];
}

+ (void)handleIncomingURL:(NSURL *)url {
  if (!url) return;
  
  if ([url isFileURL]) {
    NSString *filePath = [url path];
    NSString *fileName = [url lastPathComponent];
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
    }
    
    NSDictionary *attrs = [[NSFileManager defaultManager] attributesOfItemAtPath:filePath error:nil];
    NSNumber *fileSize = attrs ? attrs[NSFileSize] : @0;
    
    NSDictionary *fileObj = @{
      @"uri": [url absoluteString],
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
      for (NSURLQueryItem *item in components.queryItems) {
        if ([item.name isEqualToString:@"url"]) {
          payload[@"url"] = item.value;
          payload[@"type"] = @"link";
        } else if ([item.name isEqualToString:@"text"]) {
          payload[@"text"] = item.value;
          if (!payload[@"type"]) payload[@"type"] = @"text";
        } else if ([item.name isEqualToString:@"type"]) {
          payload[@"type"] = item.value;
        } else if ([item.name isEqualToString:@"subject"]) {
          payload[@"subject"] = item.value;
        }
      }
      if (payload.count > 0) {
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
  return data;
}

RCT_EXPORT_METHOD(getInitialShareIntent:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    NSUserDefaults *groupDefaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupId];
    NSDictionary *data = [groupDefaults dictionaryForKey:kSharedDataKey];
    if (data) {
      [groupDefaults removeObjectForKey:kSharedDataKey];
      [groupDefaults synchronize];
    }
    if (!data) {
      data = [[NSUserDefaults standardUserDefaults] dictionaryForKey:kSharedDataKey];
      if (data) {
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:kSharedDataKey];
        [[NSUserDefaults standardUserDefaults] synchronize];
      }
    }
    if (data) {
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
  NSUserDefaults *groupDefaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupId];
  if (groupDefaults) {
    [groupDefaults removeObjectForKey:kSharedDataKey];
    [groupDefaults synchronize];
  }
  [[NSUserDefaults standardUserDefaults] removeObjectForKey:kSharedDataKey];
  [[NSUserDefaults standardUserDefaults] synchronize];
}

@end
