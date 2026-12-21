from rest_framework.pagination import PageNumberPagination


class PaginaPadrao(PageNumberPagination):
    """20 por página, mas o front pode pedir até 200 com ?page_size= (menos requisições ao carregar tudo)."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200
