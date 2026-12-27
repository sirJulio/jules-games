// Hangman: the words the game picks, for "same word" rounds, for the bot's turn to set one, and for "Pick one for me".
// Everyday words of 6 to 8 letters, Australian spelling. Add more anywhere; tests/hangman.test.mjs checks the list.
export const WORDS = `
abacus acrobat airport alphabet anchor animal ankles antique apricot apron armchair artist athlete autumn avocado awkward
babble backpack badger bakery balcony balloon bandage banjos banquet barbecue bargain barking basket bathroom battery beanie bedroom beetle bicycle billabong biscuit blanket blizzard blossom blowfly bonfire bookcase boomerang borrow bottle bouncy bracelet branch bravery breakfast breeze bridge brother brolly bubble bucket budgie buffalo builder bulldog bumpy burger butcher button buzzing
cabbage cactus calendar camera camping candle canteen capsicum captain caramel caravan cardigan carnival carpet carrot cartoon castle ceiling celery century cereal champion chapter charcoal cheeky cheese cherry chicken chimney chocolate choppy chutney cinema circus classic climber clothing clumsy coastal cobweb cockatoo coconut coffee collar comedy compass computer concert cookie corner costume cottage cotton cousin cowboy cracker crayon creature cricket crochet crumble crumpet crystal cuddle cupboard curious curtain cushion custard customer cyclone
daffodil dancer daring daughter daylight deckchair delivery dentist desert dessert detective diamond dinghy dinner dinosaur disguise dolphin donkey doorbell doughnut dragon drawer dressing drizzle drummer dugong dumpling
eagles earring earthy echidna eclipse eggplant elastic elbows elephant elevator embrace emerald emperor engine envelope evening explorer eyebrow
fabric factory fairy falcon family farmer fashion feather festival fiddle finger fireman firework fishing flannel flicker flipper flower fluffy flying football footpath forest fountain fragile freckle freezer friend frozen furnace
galaxy gallery garage garden garlic gecko gentle ginger giraffe glasses glitter gloves goanna goblin goggles gorilla gossip grandma granny grapes gravity groovy grumpy guitar gumboots gumnut gymnast
haircut hallway halfway hammer hammock hamster handbag handle harbour harvest haunted headache heater hedgehog helmet hiccup hiking holiday honest honeybee horizon hospital hotdog hungry husband hydrant
iceberg icicle igloos imagine insect invite island itchy
jacket jackpot jellybean jersey jigsaw jogger joking journal journey juggle jumble jumper jungle
kangaroo kayak kennel kettle keyboard kidney kingdom kitchen kitten kneecap knight koalas kookaburra
ladder ladybug lagoon lamington lantern laundry lawnmower leather lemonade leopard letter lettuce library lifeboat lightning linen lipstick liquid lizard lobster locker lollipop lorikeet luggage lunchbox
machine magazine magical magnet magpie mailbox mandarin mango marble market marmalade massage mattress meadow measure mechanic medicine mermaid message midnight mirror mischief mittens monkey monster morning mosquito motorway mountain muddle muffin museum mushroom musical mustard mystery
napkin narrow nature necklace needle nephew nervous newspaper nibble nightie nonsense noodle notebook nugget number nursery
oatmeal object ocean octopus office olives onions opener orange orchard orchestra ordinary ostrich outback outdoors oyster
package paddle paddock painter pajamas palace pancake panther paprika parachute parade parcel parent parrot party passport pastry pavlova peanut pebble pelican penguin pepper perfume photo piano picnic picture pigeon pillow pineapple pirate pizzas planet plaster platypus player plumber pocket polite popcorn porridge possum postcard potato pottery present pretzel princess printer pudding puddle pumpkin puppet puzzle pyjamas pyramid
quarter question quilts quokka quoll
rabbit raccoon racquet railway rainbow raincoat raspberry rattle recipe referee reptile rescue ribbon riddle robber rocket roster rowboat rubbish rucksack runner
saddle sailor salami salmon sandals sandwich satellite sausage scarecrow school science scissors scooter scratch season secret seagull seaweed seesaw shadow shampoo shelter sheriff shiver shopping shoulder shower shriek sidecar silver singer sister skeleton slipper smooth snorkel snowman snuggle soccer socket soldier spanner sparkle spider spinach splash sponge spooky sprinkle squash squid squirrel stable stadium station sticker stomach stormy strange stream street stretch strudel student sultana summer sunburn sundae sunrise sunscreen sunset surfing surprise suitcase swallow sweater swimmer swooping symbol syrup
tadpole tailor tambourine tangle teacher teapot teaspoon telegram temple tennis termite theatre thimble thirsty thunder ticket tickle tissue toaster toddler toffee tomato tomorrow tongue toolbox tornado tortoise tourist towel tractor traffic trailer trampoline treasure treehouse trolley trophy trouble trousers trumpet tulips tunnel turnip turtle twenty
umbrella umpire unicorn uniform unlock upstairs useful
vacuum valley vampire vanilla vegemite velvet verandah village vinegar violin visitor volcano voyage vulture
waffle waiter walnut wardrobe warning warrior washing waterfall wattle weather wedding weekend weird whisker whisper whistle wicket widget wildlife window winner winter wizard wobble wombat wonder woollen workshop wriggle wrinkle
yabbies yawning yoghurt younger yummy
zebras zigzag zipper zombie zucchini
`.trim().split(/\s+/).filter((w) => w.length >= 6 && w.length <= 8 && w !== "pajamas").map((w) => w.toUpperCase());
