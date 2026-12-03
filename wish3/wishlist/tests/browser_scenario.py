import os
from playwright.sync_api import sync_playwright,expect
from uuid import uuid4
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
    owner=browser.new_page(viewport={"width":390,"height":844})
    friend=browser.new_page()
    def register(page,url):
        page.goto(url)
        page.get_by_role('button',name='Зарегистрироваться').click()
        page.get_by_label('Почта').fill(f'{uuid4()}@example.org')
        page.get_by_label('Пароль').fill('browser-test-password')
        page.get_by_role('button',name='Создать аккаунт').click()
    register(owner,os.environ.get('TEST_URL','http://localhost:8000'))
    owner.get_by_label('Название',exact=True).fill('Список для друзей')
    owner.get_by_text('Создать список',exact=True).click()
    owner.wait_for_url('**/s/*')
    register(friend,owner.url)
    expect(friend.get_by_text('Пока нет подарков.')).to_be_visible()
    owner.get_by_text('Добавить подарок',exact=True).click()
    owner.get_by_label('Название',exact=True).fill('Чайник')
    owner.get_by_role('button',name='Добавить',exact=True).click()
    expect(friend.get_by_role('heading',name='Чайник')).to_be_visible(timeout=5000)
    friend.get_by_text('Забронировать',exact=True).click()
    expect(friend.get_by_text('Отменить мою бронь')).to_be_visible()
    expect(owner.get_by_text('Забронировано',exact=True)).to_have_count(0)
    assert owner.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print("Mobile owner, invited friend, live gift and reservation verified")
