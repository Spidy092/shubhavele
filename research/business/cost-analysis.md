# Cost and unit economics

Evidence checked 2026-11-30. Model contribution per order as price collected less transaction fees, production labor, support, generation, allocated hosting and refunds. Separate taxes from revenue and ask an accountant to verify treatment.

| Driver | Model or public rate reference |
|---|---|
| Payment gateway | Razorpay advertises 2% plus applicable GST for its standard domestic gateway pricing. Method and merchant exceptions apply. [Razorpay](https://razorpay.com/pricing/) |
| Storage and delivery | Model GB-months, object reads and transfer separately. Compare S3/CloudFront and R2/CDN using measured asset sizes and download rates. [S3](https://aws.amazon.com/s3/pricing/) · [CloudFront](https://aws.amazon.com/cloudfront/pricing/) · [R2](https://developers.cloudflare.com/r2/pricing/) |
| Image generation | Multiply actual billed inputs and outputs by recorded attempts per approved asset. Track editing and client approval separately. [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| Support | Instrument actual proof/revision and guest support time. Avoid bundling unbounded work into a fixed price. |
| Example | At a hypothetical ₹1,499 paid order, a 2% gateway fee is ₹29.98 before tax on the fee. At ₹500 production, ₹150 support and ₹50 combined generation/delivery, modeled contribution is ₹769.02 before other taxes, refunds or fixed overhead. These are illustrative inputs. |

The local environment uses no external hosting and incurred no authorized vendor spend through this project.
