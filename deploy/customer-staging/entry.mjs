import app from '../../workers/application/index.mjs';
import {createStagingGateway} from './gateway.mjs';

export default createStagingGateway(app);
