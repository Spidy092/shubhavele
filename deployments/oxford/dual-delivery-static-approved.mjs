// Exact existing dual-origin wrapper, with the version-pinned static apex.
import apexDelivery from './delivery-static-approved.mjs'
import {withApexDelivery} from './dual-delivery-two-generations.mjs'
export default withApexDelivery(apexDelivery)
