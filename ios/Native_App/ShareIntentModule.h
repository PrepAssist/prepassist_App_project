#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface ShareIntentModule : RCTEventEmitter <RCTBridgeModule>

+ (void)handleAppGroupShare;
+ (void)handleIncomingURL:(NSURL *)url;
+ (void)saveSharedPayload:(NSDictionary *)payload;

@end
