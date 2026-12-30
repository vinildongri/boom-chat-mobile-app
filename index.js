/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registerBackgroundNotificationHandler } from './src/utils/notifications';
import { registerBackgroundPushHandler } from './src/utils/pushService';

registerBackgroundNotificationHandler();
registerBackgroundPushHandler();

AppRegistry.registerComponent(appName, () => App);
