// Register native background GPS TaskManager handler at root entry before React mounts
import './src/tasks/backgroundLocationTask';
import { registerRootComponent } from 'expo';
import App from './src/App';

registerRootComponent(App);
