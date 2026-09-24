#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <ReactAppDependencyProvider/RCTAppDependencyProvider.h>
#import <React/RCTLinkingManager.h>
#import <Firebase.h>
#import "ShareIntentModule.h"
#import <SingularBridge.h>

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  NSString *filePath = [[NSBundle mainBundle] pathForResource:@"GoogleService-Info" ofType:@"plist"];
  if (filePath != nil && [FIRApp defaultApp] == nil) {
    [FIRApp configure];
  }
  self.moduleName = @"Native_App";
  self.dependencyProvider = [RCTAppDependencyProvider new];
  self.initialProps = @{};

  [SingularBridge startSessionWithLaunchOptions:launchOptions];

  if (launchOptions[UIApplicationLaunchOptionsURLKey]) {
    NSURL *launchUrl = launchOptions[UIApplicationLaunchOptionsURLKey];
    [ShareIntentModule handleIncomingURL:launchUrl];
  }

  BOOL success = [super application:application didFinishLaunchingWithOptions:launchOptions];
  self.window.backgroundColor = [UIColor blackColor];
  return success;
}

- (BOOL)application:(UIApplication *)app
            openURL:(NSURL *)url
            options:(NSDictionary<UIApplicationOpenURLOptionsKey,id> *)options
{
  [ShareIntentModule handleIncomingURL:url];
  [ShareIntentModule handleAppGroupShare];
  return [RCTLinkingManager application:app openURL:url options:options];
}

- (BOOL)application:(UIApplication *)application
continueUserActivity:(nonnull NSUserActivity *)userActivity
 restorationHandler:(nonnull void (^)(NSArray<id<UIUserActivityRestoring>> * _Nullable))restorationHandler
{
  [ShareIntentModule handleAppGroupShare];
  [SingularBridge startSessionWithUserActivity:userActivity];
  return [RCTLinkingManager application:application
                   continueUserActivity:userActivity
                     restorationHandler:restorationHandler];
}

- (void)applicationDidBecomeActive:(UIApplication *)application
{
  [ShareIntentModule handleAppGroupShare];
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end
